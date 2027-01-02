"""Sends one prompt to the Claude API with the key that came with the request."""

import logging

import anthropic

from .errors import AiError
from .schemas import Reply, Usage

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 90
MAX_TOKENS = 16_000


def _client(api_key: str | None) -> anthropic.Anthropic:
    if not api_key:
        raise AiError(503, "Add a Claude API key in the model settings.")
    return anthropic.Anthropic(
        api_key=api_key,
        # Fixed, so that a variable on this machine cannot send the key somewhere else
        base_url="https://api.anthropic.com",
        timeout=TIMEOUT_SECONDS,
        max_retries=1,
    )


def _to_error(error: anthropic.APIError) -> AiError:
    status = getattr(error, "status_code", None)
    # The message of the API can name the account, so only the kind of error is logged
    logger.error("Claude API failed: %s (%s)", type(error).__name__, status)
    if isinstance(error, anthropic.APITimeoutError):
        return AiError(504, "The Claude API took too long to answer.")
    if isinstance(error, anthropic.APIConnectionError):
        return AiError(503, "The Claude API could not be reached.")
    if status == 401:
        return AiError(503, "The Claude API key is not valid.")
    if status in (402, 403) or "credit balance" in str(error).lower():
        return AiError(
            503, "The Claude API key has no credit or no access to this model."
        )
    if status == 404:
        return AiError(
            502, "The Claude API key cannot use this model. Choose another one."
        )
    if status == 429:
        return AiError(429, "The Claude API limit is reached. Try again later.")
    return AiError(502, "The Claude API could not answer. Try again.")


def ask_api(system: str, prompt: str, model: str, api_key: str | None) -> Reply:
    client = _client(api_key)
    try:
        message = client.messages.create(
            model=model,
            max_tokens=MAX_TOKENS,
            system=system,
            messages=[{"role": "user", "content": prompt}],
        )
    except anthropic.APIError as error:
        raise _to_error(error) from error

    if message.stop_reason == "refusal":
        raise AiError(502, "Claude declined to answer this question.")
    text = "".join(
        block.text for block in message.content if block.type == "text"
    ).strip()
    if not text:
        raise AiError(502, "The Claude API could not answer. Try again.")
    usage = message.usage
    return Reply(
        text=text,
        # Nothing is cached, because every prompt is different
        usage=Usage.priced(model, usage.input_tokens, 0, usage.output_tokens),
    )


def check_key(model: str, api_key: str | None) -> None:
    """Looks up the model, which costs nothing and fails when the key is wrong."""
    client = _client(api_key)
    try:
        client.models.retrieve(model)
    except anthropic.APIError as error:
        raise _to_error(error) from error
