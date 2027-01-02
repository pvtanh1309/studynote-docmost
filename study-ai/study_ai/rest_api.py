"""Calls AI services over HTTPS with the key that came with the request."""

import json
import logging
import time
from typing import Any

import httpx

from .errors import AiError

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 90


def call(
    name: str,
    method: str,
    url: str,
    headers: dict[str, str],
    body: dict[str, Any] | None = None,
) -> dict[str, Any]:
    deadline = time.monotonic() + TIMEOUT_SECONDS
    content = bytearray()
    try:
        # DeepSeek sends blank lines while it works, so a read timeout alone would never end the call
        with httpx.stream(
            method, url, headers=headers, json=body, timeout=TIMEOUT_SECONDS
        ) as response:
            for chunk in response.iter_bytes():
                content += chunk
                if time.monotonic() > deadline:
                    raise httpx.ReadTimeout("deadline")
    except httpx.TimeoutException as error:
        raise AiError(504, f"The {name} API took too long to answer.") from error
    except httpx.HTTPError as error:
        logger.error("%s API failed: %s", name, type(error).__name__)
        raise AiError(503, f"The {name} API could not be reached.") from error

    if response.status_code != 200:
        # The message of the API can repeat part of the key, so only the status is logged
        logger.error("%s API failed (%s)", name, response.status_code)
        raise _to_error(name, response.status_code, bytes(content))
    try:
        data = json.loads(content)
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise AiError(502, f"The {name} API could not answer. Try again.")
    return data


def _to_error(name: str, status: int, content: bytes) -> AiError:
    # Gemini reports a wrong key as a bad request
    if status == 401 or b"API_KEY_INVALID" in content:
        return AiError(503, f"The {name} API key is not valid.")
    if status in (402, 403) or b"FAILED_PRECONDITION" in content:
        return AiError(
            503, f"The {name} API key has no credit or no access to this model."
        )
    if status == 404:
        return AiError(
            502, f"The {name} API key cannot use this model. Choose another one."
        )
    if status == 429:
        return AiError(429, f"The {name} API limit is reached. Try again later.")
    return AiError(502, f"The {name} API could not answer. Try again.")
