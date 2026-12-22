"""Shared browser-smoke settings for the demo and isolated QA servers."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = os.getenv('GRIDSENSE_FRONTEND_URL', 'http://127.0.0.1:5173').rstrip('/')
ARTIFACTS = Path(os.getenv('GRIDSENSE_ARTIFACT_DIR', ROOT / 'runtime'))


def screenshot_path(name: str) -> str:
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    return str(ARTIFACTS / name)
