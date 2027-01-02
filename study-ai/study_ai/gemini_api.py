"""Sends one prompt to the Gemini API."""

from .errors import AiError
from .rest_api import call
from .schemas import Reply, Usage

NAME = "Gemini"
# In the code, so that a setting on this machine cannot send the key somewhere else
MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models"
MAX_TOKENS = 16_000


def _headers(api_key: str | None) -> dict[str, str]:
    if not api_key:
        raise AiError(503, "Add a Gemini API key in the model settings.")
    return {"x-goog-api-key": api_key}


def ask_gemini(
    system: str, prompt: str, model: str, api_key: str | None, quick: bool
) -> Reply:
    # The newer Interactions API keeps every prompt on Google's servers unless told not to
    data = call(
        NAME,
        "POST",
        f"{MODELS_URL}/{model}:generateContent",
        _headers(api_key),
        {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "maxOutputTokens": MAX_TOKENS,
                "thinkingConfig": {"thinkingLevel": "low" if quick else "medium"},
            },
        },
    )
    candidate = (data.get("candidates") or [{}])[0]
    parts = (candidate.get("content") or {}).get("parts") or []
    text = "".join(
        part.get("text") or "" for part in parts if not part.get("thought")
    ).strip()
    if not text:
        blocked = (data.get("promptFeedback") or {}).get("blockReason")
        if blocked or candidate.get("finishReason") not in (None, "STOP", "MAX_TOKENS"):
            raise AiError(502, "Gemini declined to answer this question.")
        raise AiError(502, "The Gemini API could not answer. Try again.")

    usage = data.get("usageMetadata") or {}
    return Reply(
        text=text,
        usage=Usage.priced(
            model,
            input_tokens=usage.get("promptTokenCount") or 0,
            cached_input_tokens=usage.get("cachedContentTokenCount") or 0,
            # Thinking is counted apart but billed as output
            output_tokens=(usage.get("candidatesTokenCount") or 0)
            + (usage.get("thoughtsTokenCount") or 0),
        ),
    )


def check_gemini(model: str, api_key: str | None) -> None:
    """Looks up the model, which costs nothing and fails when the key is wrong."""
    call(NAME, "GET", f"{MODELS_URL}/{model}", _headers(api_key))
