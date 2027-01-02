"""Runs one prompt through the Claude CLI, using the login stored on this machine."""

import json
import logging
import os
import tempfile

from .errors import cli_error
from .process import find, run_cli
from .schemas import Reply, Usage

logger = logging.getLogger(__name__)

NAME = "Claude Code"


def _environment() -> dict[str, str]:
    # An API key or another endpoint in the environment would replace the subscription login
    return {
        name: value
        for name, value in os.environ.items()
        if not name.upper().startswith(("ANTHROPIC_", "CLAUDECODE", "CLAUDE_CODE_"))
        or name.upper() in ("CLAUDE_CODE_GIT_BASH_PATH", "CLAUDE_CODE_OAUTH_TOKEN")
    }


def _command(executable: str, system: str, model: str) -> list[str]:
    return [
        executable,
        "-p",
        "--model",
        model,
        # Notes are untrusted text, so Claude gets nothing it could act with
        "--tools",
        "",
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--disable-slash-commands",
        "--no-session-persistence",
        "--output-format",
        "json",
        "--system-prompt",
        system,
    ]


def _read_usage(output: dict, model: str) -> Usage:
    # The CLI sometimes asks a small model something on its own, which `usage` leaves out
    models: dict[str, dict] = output.get("modelUsage") or {}

    def total(field: str) -> int:
        return sum(usage.get(field) or 0 for usage in models.values())

    cached = total("cacheReadInputTokens")
    return Usage(
        # The full name, where `model` can be a short one such as "sonnet"
        model=max(models, key=lambda name: models[name].get("costUSD") or 0)
        if models
        else model,
        input_tokens=total("inputTokens") + total("cacheCreationInputTokens") + cached,
        cached_input_tokens=cached,
        output_tokens=total("outputTokens"),
        cost_usd=output.get("total_cost_usd"),
    )


def ask_claude(system: str, prompt: str, model: str) -> Reply:
    executable = find(NAME, "claude")
    # An empty folder keeps project files such as CLAUDE.md out of the prompt
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        code, stdout, stderr = run_cli(
            NAME, _command(executable, system, model), prompt, folder, _environment()
        )

    try:
        output = json.loads(stdout)
        result = str(output.get("result") or "")
        failed = bool(output.get("is_error")) or code != 0
    except (ValueError, AttributeError):
        result, failed = stderr or stdout, True

    if failed or not result.strip():
        logger.error("Claude CLI failed (exit %s): %s", code, result[:300])
        raise cli_error(NAME, "claude", result)
    return Reply(text=result.strip(), usage=_read_usage(output, model))
