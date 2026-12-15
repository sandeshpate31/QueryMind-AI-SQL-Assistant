import pytest

from app.config import settings
from app.services import ollama_service

pytestmark = pytest.mark.needs_fake


def test_status_online_with_model():
    status = ollama_service.status()
    assert status["online"]
    assert status["model_available"]
    assert any(m["name"] == "qwen2.5-coder:7b" for m in status["models"])


def test_status_offline(monkeypatch):
    monkeypatch.setattr(settings, "ollama_host", "http://127.0.0.1:1")
    status = ollama_service.status()
    assert not status["online"]
    assert "Cannot reach Ollama" in status["error"]


def test_missing_model_message():
    with pytest.raises(ollama_service.OllamaError) as e:
        ollama_service.chat([{"role": "user", "content": "hi"}], model="not-installed:1b")
    assert e.value.kind == "model_missing"
    assert "ollama pull not-installed:1b" in e.value.message


def test_chat_stream_joins_tokens(fake):
    pieces = list(ollama_service.chat_stream([
        {"role": "system", "content": "x"}, {"role": "user", "content": "top 5 customers"}]))
    assert len(pieces) > 3
    assert "".join(pieces).startswith("SELECT")
    last = fake.app.state.requests[-1]
    assert last["options"]["temperature"] == 0
    assert last["stream"] is True


def test_offline_raises_clear_error(monkeypatch):
    monkeypatch.setattr(settings, "ollama_host", "http://127.0.0.1:1")
    with pytest.raises(ollama_service.OllamaError) as e:
        list(ollama_service.chat_stream([{"role": "user", "content": "x"}]))
    assert e.value.kind == "offline"
