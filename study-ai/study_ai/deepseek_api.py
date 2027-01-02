"""Sends one prompt to the DeepSeek API."""

from .errors import AiError
from .rest_api import call
from .schemas import Reply, Usage

NAME = "DeepSeek"
# In the code, so that a setting on this machine cannot send the key somewhere else
BASE_URL = "https://api.deepseek.com"
MAX_TOKENS = 16_000


def _headers(api_key: str | None) -> dict[str, str]:
    if not api_key:
        raise AiError(503, "Add a DeepSeek API key in the model settings.")
    return {"Authorization": f"Bearer {api_key}"}


def ask_deepseek(
    system: str, prompt: str, model: str, api_key: str | None, quick: bool
) -> Reply:
    data = call(
        NAME,
        "POST",
        f"{BASE_URL}/chat/completions",
        _headers(api_key),
        {
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": prompt},
            ],
            "max_tokens": MAX_TOKENS,
            "reasoning_effort": "none" if quick else "low",
        },
    )
    choice = (data.get("choices") or [{}])[0]
    text = ((choice.get("message") or {}).get("content") or "").strip()
    if choice.get("finish_reason") == "content_filter":
        raise AiError(502, "DeepSeek declined to answer this question.")
    if not text:
        raise AiError(502, "The DeepSeek API could not answer. Try again.")

    usage = data.get("usage") or {}
    return Reply(
        text=text,
        usage=Usage.priced(
            model,
            input_tokens=usage.get("prompt_tokens") or 0,
            cached_input_tokens=usage.get("prompt_cache_hit_tokens") or 0,
            output_tokens=usage.get("completion_tokens") or 0,
        ),
    )


def check_deepseek(model: str, api_key: str | None) -> None:
    """Lists the models, which costs nothing and fails when the key is wrong."""
    models = call(NAME, "GET", f"{BASE_URL}/models", _headers(api_key)).get("data")
    if model not in [item.get("id") for item in models or []]:
        raise AiError(
            502, "The DeepSeek API key cannot use this model. Choose another one."
        )
