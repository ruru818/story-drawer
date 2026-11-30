"""Claude model used for each task; override with the SD_*_MODEL environment variables."""

import os

MODELS = {
    "extract": os.environ.get("SD_EXTRACT_MODEL", "claude-sonnet-5-5"),
    "verify": os.environ.get("SD_VERIFY_MODEL", "claude-opus-5-5"),
    "agent": os.environ.get("SD_AGENT_MODEL", "claude-sonnet-5-5"),
}

