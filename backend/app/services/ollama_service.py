import json
from collections.abc import Iterator

import httpx

from app.config import settings
from app.services import settings_service


class OllamaError(Exception):
    def __init__(self, message: str, kind: str = "ollama"):
        super().__init__(message)
        self.message = message
        self.kind = kind


def _url(path: str) -> str:
    return settings.ollama_host.rstrip("/") + path


def _options(temperature: float, max_tokens: int | None) -> dict:
    opts = {"temperature": temperature, "num_ctx": settings.ollama_num_ctx, "top_p": 0.9}
    if max_tokens:
        opts["num_predict"] = max_tokens
    return opts


def _raise_for(response: httpx.Response, model: str) -> None:
    if response.status_code == 404:
        raise OllamaError(f"The model '{model}' is not installed. Run: ollama pull {model}", kind="model_missing")
    if response.status_code >= 400:
        try:
            detail = response.json().get("error", "")
        except Exception:
            detail = response.text[:200]
        raise OllamaError(f"Ollama returned an error: {detail or response.status_code}")


def _unreachable() -> OllamaError:
    return OllamaError(
        f"Cannot reach Ollama at {settings.ollama_host}. Start the Ollama app or run 'ollama serve'",
        kind="offline",
    )


def status() -> dict:
    model = settings_service.model()
    result = {"online": False, "host": settings.ollama_host, "version": None, "model": model,
              "model_available": False, "models": [], "error": None}
    try:
        with httpx.Client(timeout=4) as client:
            version = client.get(_url("/api/version"))
            if version.status_code == 200:
                result["version"] = version.json().get("version")
            tags = client.get(_url("/api/tags"))
            tags.raise_for_status()
    except httpx.HTTPError:
        result["error"] = _unreachable().message
        return result

    models = []
    for m in tags.json().get("models", []):
        details = m.get("details") or {}
        models.append({
            "name": m.get("name") or m.get("model"),
            "size": m.get("size"),
            "parameter_size": details.get("parameter_size"),
            "quantization": details.get("quantization_level"),
            "family": details.get("family"),
            "modified_at": m.get("modified_at"),
        })
    names = {m["name"] for m in models}
    result["online"] = True
    result["models"] = models
    result["model_available"] = model in names or f"{model}:latest" in names
    if not result["model_available"]:
        result["error"] = f"Model '{model}' is not installed. Run: ollama pull {model}"
    return result


def chat(messages: list[dict], temperature: float = 0.0, max_tokens: int | None = None,
         json_mode: bool = False, model: str | None = None) -> str:
    model = model or settings_service.model()
    body = {"model": model, "messages": messages, "stream": False, "keep_alive": "30m",
            "options": _options(temperature, max_tokens)}
    if json_mode:
        body["format"] = "json"
    try:
        with httpx.Client(timeout=settings.ollama_timeout_seconds) as client:
            r = client.post(_url("/api/chat"), json=body)
    except httpx.TimeoutException:
        raise OllamaError("The model took too long to respond. Try a smaller model or a shorter question",
                          kind="timeout")
    except httpx.HTTPError:
        raise _unreachable()
    _raise_for(r, model)
    return (r.json().get("message") or {}).get("content", "")


def chat_stream(messages: list[dict], temperature: float = 0.0, max_tokens: int | None = None,
                model: str | None = None) -> Iterator[str]:
    model = model or settings_service.model()
    body = {"model": model, "messages": messages, "stream": True, "keep_alive": "30m",
            "options": _options(temperature, max_tokens)}
    try:
        with httpx.Client(timeout=httpx.Timeout(settings.ollama_timeout_seconds, connect=5)) as client:
            with client.stream("POST", _url("/api/chat"), json=body) as r:
                if r.status_code >= 400:
                    r.read()
                    _raise_for(r, model)
                for line in r.iter_lines():
                    if not line.strip():
                        continue
                    try:
                        chunk = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    if chunk.get("error"):
                        raise OllamaError(f"Ollama returned an error: {chunk['error']}")
                    piece = (chunk.get("message") or {}).get("content", "")
                    if piece:
                        yield piece
                    if chunk.get("done"):
                        break
    except httpx.TimeoutException:
        raise OllamaError("The model took too long to respond. Try a smaller model or a shorter question",
                          kind="timeout")
    except httpx.HTTPError:
        raise _unreachable()
