import base64
import json

import pytest
from fastapi import HTTPException

from sd import studio_providers as providers


def token(method, sub="writer"):
    claims = {"sub": sub, "amr": [{"method": method}]}
    data = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
    return f"header.{data}.sig"


@pytest.mark.parametrize(
    "method,identities,allowed",
    [
        ("oauth", ["google"], True),
        ("oauth", ["email", "google"], True),
        ("password", ["google", "email"], False),
        ("oauth", ["email"], False),
        ("oauth", ["google", "github"], False),
        ("oauth", [], False),
    ],
)
def test_author_requires_google_oauth(monkeypatch, method, identities, allowed):
    monkeypatch.setenv("SUPABASE_URL", "https://fixture.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture")
    user = {
        "id": "writer",
        "email_confirmed_at": "2026-01-01",
        "identities": [{"provider": p} for p in identities],
        "user_metadata": {"provider": "google"},
    }

    def verified(method, url, **unused):
        assert method == "GET" and url.endswith("/auth/v1/user")
        return user

    monkeypatch.setattr(providers, "network", verified)
    if allowed:
        assert providers.AuthorDB(token(method)).user_id == "writer"
    else:
        with pytest.raises(HTTPException) as exc:
            providers.AuthorDB(token(method))
        assert exc.value.status_code == 401
