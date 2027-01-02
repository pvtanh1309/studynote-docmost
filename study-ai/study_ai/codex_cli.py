"""Runs one prompt through the Codex CLI, using the login stored on this machine."""

import json
import logging
import os
import subprocess
import tempfile
import time
from pathlib import Path

from .errors import AiError, cli_error
from .process import execute, find, run_cli
from .schemas import Reply, Usage

logger = logging.getLogger(__name__)

NAME = "Codex"
MODELS_TIMEOUT_SECONDS = 20
MODELS_CACHE_SECONDS = 600

# Notes are untrusted text, so Codex gets nothing it could read files or run commands with
DISABLED_FEATURES = [
    "shell_tool",
    "unified_exec",
    "code_mode_host",
    "view_image",
    "browser_use",
    "computer_use",
    "in_app_browser",
    "image_generation",
    "multi_agent",
    "apps",
    "plugins",
    "remote_plugin",
    "hooks",
    "goals",
    "tool_suggest",
    "skill_search",
]

_models: tuple[float, list[dict[str, str]]] | None = None


def _environment() -> dict[str, str]:
    # An API key or another endpoint in the environment would replace the subscription login
    return {
        name: value
        for name, value in os.environ.items()
        if not name.upper().startswith(("OPENAI_", "CODEX_"))
        or name.upper() == "CODEX_HOME"
    }


def _command(executable: str, instructions: Path, model: str, quick: bool) -> list[str]:
    settings = [
        f"model_instructions_file={instructions.as_posix()}",
        "web_search=disabled",
        # Keeps AGENTS.md files out of the prompt
        "project_doc_max_bytes=0",
        *(["model_reasoning_effort=low"] if quick else []),
    ]
    return [
        executable,
        "exec",
        "--model",
        model,
        "--sandbox",
        "read-only",
        "--ephemeral",
        "--ignore-user-config",
        "--ignore-rules",
        "--skip-git-repo-check",
        "--json",
        *(part for setting in settings for part in ("-c", setting)),
        *(part for feature in DISABLED_FEATURES for part in ("--disable", feature)),
        "-",
    ]


def _read_events(stdout: str) -> tuple[str, str, dict[str, int]]:
    """Returns the last answer, the error that ended the turn and the token counts."""
    answer = error = ""
    usage: dict[str, int] = {}
    for line in stdout.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if not isinstance(event, dict):
            continue
        item = event.get("item") or {}
        if (
            event.get("type") == "item.completed"
            and item.get("type") == "agent_message"
        ):
            answer = str(item.get("text") or "")
        elif event.get("type") == "turn.failed":
            error = str((event.get("error") or {}).get("message") or "failed")
        elif event.get("type") == "error":
            # Also reports retries, which do not matter once an answer arrives
            error = error or str(event.get("message") or "")
        elif event.get("type") == "turn.completed":
            error = ""
            usage = event.get("usage") or {}
    return answer, error, usage


def ask_codex(system: str, prompt: str, model: str, quick: bool = False) -> Reply:
    executable = find(NAME, "codex")
    with (
        tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder,
        tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as settings,
    ):
        instructions = Path(settings, "instructions.md")
        instructions.write_text(system, encoding="utf-8")
        code, stdout, stderr = run_cli(
            NAME,
            _command(executable, instructions, model, quick),
            prompt,
            folder,
            _environment(),
        )

    answer, error, usage = _read_events(stdout)
    if code != 0 or error or not answer.strip():
        reason = error or stderr
        logger.error("Codex CLI failed (exit %s): %s", code, reason[:300])
        raise cli_error(NAME, "codex login", reason)
    return Reply(
        text=answer.strip(),
        usage=Usage.priced(
            model,
            input_tokens=usage.get("input_tokens") or 0,
            cached_input_tokens=usage.get("cached_input_tokens") or 0,
            output_tokens=usage.get("output_tokens") or 0,
        ),
    )


def list_codex_models() -> list[dict[str, str]]:
    """The models depend on the plan, so Codex itself has to say which ones it offers."""
    global _models
    if _models and time.monotonic() - _models[0] < MODELS_CACHE_SECONDS:
        return _models[1]
    try:
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            _, stdout, _ = execute(
                [find(NAME, "codex"), "debug", "models"],
                "",
                folder,
                _environment(),
                MODELS_TIMEOUT_SECONDS,
            )
        models = [
            {"id": model["slug"], "name": model["display_name"]}
            for model in json.loads(stdout)["models"]
            if model.get("visibility") == "list"
        ]
    except (
        AiError,
        OSError,
        subprocess.TimeoutExpired,
        ValueError,
        KeyError,
        TypeError,
    ) as error:
        logger.warning("Could not list the Codex models: %s", error)
        return []
    _models = (time.monotonic(), models)
    return models
