"""Select the fast local SQLite fixture or the published synthetic ML adapter."""
from __future__ import annotations

import os

from .data import ControlledDataService


def create_data_service():
    mode = os.getenv("GRID_SENSE_DATA_SERVICE", "sqlite").lower()
    if mode not in {"ml", "analytics"}:
        return ControlledDataService()
    try:
        from backend.ml_data.ai_adapter import MLDataAdapter
        from backend.ml_data.analytics import Analytics
        return MLDataAdapter(Analytics())
    except (ImportError, ModuleNotFoundError) as exc:
        if os.getenv("GRID_SENSE_DATA_REQUIRED", "0") == "1":
            raise RuntimeError("GRID_SENSE_DATA_SERVICE=ml requires the ML dependencies") from exc
        return ControlledDataService()
