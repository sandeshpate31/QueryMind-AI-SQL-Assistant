import os
import sys
import tempfile
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(Path(__file__).resolve().parent))

_fake = None


def pytest_addoption(parser):
    parser.addoption("--live", action="store_true", help="Run tests against the real Ollama in backend/.env")


def pytest_configure(config):
    global _fake
    config.addinivalue_line("markers", "live: needs a real Ollama server with the configured model")
    os.environ["APP_DB_PATH"] = str(Path(tempfile.mkdtemp()) / "test_app.db")
    if not config.getoption("--live"):
        from fake_ollama import FakeOllama
        _fake = FakeOllama().__enter__()
        os.environ["OLLAMA_HOST"] = _fake.url
        os.environ["OLLAMA_MODEL"] = "qwen2.5-coder:7b"


def pytest_unconfigure(config):
    if _fake:
        _fake.__exit__()


def pytest_collection_modifyitems(config, items):
    live = config.getoption("--live")
    for item in items:
        if "live" in item.keywords and not live:
            item.add_marker(pytest.mark.skip(reason="needs --live and a running Ollama"))
        if live and "live" not in item.keywords and "needs_fake" in item.keywords:
            item.add_marker(pytest.mark.skip(reason="uses the fake Ollama server"))


@pytest.fixture(scope="session")
def db_available():
    from app.db.target import ping
    info = ping()
    if not info["connected"]:
        pytest.skip(f"PostgreSQL not available: {info['error']}")
    return info


@pytest.fixture(scope="session")
def client(db_available):
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def fake():
    return _fake
