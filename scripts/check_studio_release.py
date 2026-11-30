"""Inspect the deployed OAuth entry point. Never completes a user's consent flow."""

import base64
import hashlib
import json
import os
import secrets
from urllib.parse import parse_qs, urlsplit

import httpx

from sd.studio_providers import google_login_enabled, supabase_config


def return_origin(state):
    # Some Auth versions expose the allowlisted application return in a signed
    # state. Others keep it entirely server-side; its result is then unknown.
    try:
        _, data, _ = state.split(".")
        claims = json.loads(base64.urlsafe_b64decode(data + "=" * (-len(data) % 4)))
        return claims.get("referrer") or None
    except (ValueError, TypeError, AttributeError):
        return None


def check():
    url, key = supabase_config()
    if not url or not key:
        print("Google OAuth readiness: project configuration missing", flush=True)
        return
    app = (
        os.environ.get("RENDER_EXTERNAL_URL")
        or "https://story-drawer-authors.onrender.com"
    ).rstrip("/") + "/"
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(secrets.token_bytes(32)).digest())
        .decode()
        .rstrip("=")
    )
    enabled = google_login_enabled(url, key)
    try:
        response = httpx.get(
            url + "/auth/v1/authorize",
            params={
                "provider": "google",
                "redirect_to": app,
                "code_challenge": challenge,
                "code_challenge_method": "s256",
            },
            headers={"apikey": key},
            timeout=6,
            follow_redirects=False,
        )
        target = urlsplit(response.headers.get("location", ""))
        fields = parse_qs(target.query)
        redirect_ok = (
            response.is_redirect
            and target.scheme == "https"
            and target.hostname == "accounts.google.com"
            and fields.get("redirect_uri") == [url.rstrip("/") + "/auth/v1/callback"]
        )
        approved = return_origin(fields.get("state", [""])[0]) if redirect_ok else None
        allowed_return = (
            approved.rstrip("/") == app.rstrip("/")
            if isinstance(approved, str)
            else None
        )
        print(
            f"Google OAuth readiness: enabled={enabled}, Google redirect with project callback={redirect_ok}, "
            f"Render return observed={allowed_return}, HTTP={response.status_code}",
            flush=True,
        )
    except httpx.HTTPError:
        print(
            f"Google OAuth readiness: enabled={enabled}, authorization endpoint unavailable",
            flush=True,
        )


if __name__ == "__main__":
    check()
