"""Fixtures."""

import pytest


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Load custom_components/ from this repository."""
    yield


@pytest.fixture
def format2_open(monkeypatch):
    """0.21: Skripte dürfen keine Fickliste Format 2 mehr schicken. Tests der alten Verarbeitung (für JOY+) öffnen sie."""
    import custom_components.swinger_companion as sc

    monkeypatch.setattr(sc, "FORMAT2_SCRIPT_LOCKED", False)


@pytest.fixture(autouse=True)
def sync_db_tmp(monkeypatch, tmp_path):
    """0.27: die SQLite-Ablage des Abgleichs je Test in einem eigenen, leeren Ordner (HA-Tests halten Stores sonst im Speicher)."""
    import custom_components.swinger_companion.app_sync as sy

    monkeypatch.setattr(sy, "SYNC_DB", str(tmp_path / "sync.db"))
    yield
