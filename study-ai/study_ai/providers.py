"""Chooses where a prompt goes: a CLI that is signed in on this machine, or an API."""

import os
import shutil
from typing import Literal

from .anthropic_api import ask_api, check_key
from .claude_cli import ask_claude
from .codex_cli import ask_codex, list_codex_models
from .deepseek_api import ask_deepseek, check_deepseek
from .errors import AiError
from .gemini_api import ask_gemini, check_gemini
from .schemas import Connection, Model, Provider, Reply

SEARCH_MODEL = os.environ.get("STUDY_AI_SEARCH_MODEL", "haiku")
ANSWER_MODEL = os.environ.get("STUDY_AI_ANSWER_MODEL", "sonnet")
API_SEARCH_MODEL = "claude-haiku-5-5"
API_ANSWER_MODEL = "claude-sonnet-5-6"

# The CLI turns these names into the newest version of each model
CLAUDE_CLI_MODELS = [
    Model(id="haiku", name="Claude Haiku"),
    Model(id="sonnet", name="Claude Sonnet"),
    Model(id="opus", name="Claude Opus"),
]
API_MODELS = [
    Model(id="claude-haiku-5-5", name="Claude Haiku 5.5"),
    Model(id="claude-sonnet-5-6", name="Claude Sonnet 5.6"),
    Model(id="claude-opus-5-6", name="Claude Opus 5.6"),
]
GEMINI_SEARCH_MODEL = "gemini-3.5-flash-lite"
GEMINI_ANSWER_MODEL = "gemini-3.8-flash"
GEMINI_MODELS = [
    Model(id="gemini-3.5-flash-lite", name="Gemini 3.5 Flash-Lite"),
    Model(id="gemini-3.8-flash", name="Gemini 3.8 Flash"),
    Model(id="gemini-helium", name="Gemini Helium"),
    Model(id="gemini-4-neon", name="Gemini Neon"),
    Model(id="gemini-4-carbon", name="Gemini Carbon"),
]
DEEPSEEK_MODEL = "deepseek-flash"
DEEPSEEK_MODELS = [
    Model(id="deepseek-flash", name="DeepSeek Flash"),
    Model(id="deepseek-v4-pro", name="DeepSeek V4 Pro"),
]


def list_providers() -> list[Provider]:
    has_codex = shutil.which("codex") is not None
    codex_models = (
        [Model(**model) for model in list_codex_models()] if has_codex else []
    )
    return [
        Provider(
            id="claude-cli",
            available=shutil.which("claude") is not None,
            default_model=ANSWER_MODEL,
            models=CLAUDE_CLI_MODELS,
        ),
        Provider(
            id="codex-cli",
            available=bool(codex_models),
            default_model=codex_models[0].id if codex_models else None,
            models=codex_models,
        ),
        Provider(
            id="anthropic-api",
            available=True,
            default_model=API_ANSWER_MODEL,
            models=API_MODELS,
        ),
        Provider(
            id="gemini-api",
            available=True,
            default_model=GEMINI_ANSWER_MODEL,
            models=GEMINI_MODELS,
        ),
        Provider(
            id="deepseek-api",
            available=True,
            default_model=DEEPSEEK_MODEL,
            models=DEEPSEEK_MODELS,
        ),
    ]


def _codex_model(connection: Connection) -> str:
    if connection.model:
        return connection.model
    models = list_codex_models()
    if not models:
        raise AiError(503, "Codex is not ready. Run `codex login` and try again.")
    return models[0]["id"]


def ask(
    connection: Connection, task: Literal["search", "answer"], system: str, prompt: str
) -> Reply:
    quick = task == "search"
    if connection.provider == "codex-cli":
        return ask_codex(system, prompt, _codex_model(connection), quick)
    if connection.provider == "anthropic-api":
        model = API_SEARCH_MODEL if quick else connection.model or API_ANSWER_MODEL
        return ask_api(system, prompt, model, connection.api_key)
    if connection.provider == "gemini-api":
        model = (
            GEMINI_SEARCH_MODEL if quick else connection.model or GEMINI_ANSWER_MODEL
        )
        return ask_gemini(system, prompt, model, connection.api_key, quick)
    if connection.provider == "deepseek-api":
        model = DEEPSEEK_MODEL if quick else connection.model or DEEPSEEK_MODEL
        return ask_deepseek(system, prompt, model, connection.api_key, quick)
    return ask_claude(
        system, prompt, SEARCH_MODEL if quick else connection.model or ANSWER_MODEL
    )


def check(connection: Connection) -> None:
    if connection.provider == "anthropic-api":
        check_key(connection.model or API_ANSWER_MODEL, connection.api_key)
        return
    if connection.provider == "gemini-api":
        check_gemini(connection.model or GEMINI_ANSWER_MODEL, connection.api_key)
        return
    if connection.provider == "deepseek-api":
        check_deepseek(connection.model or DEEPSEEK_MODEL, connection.api_key)
        return
    provider = next(item for item in list_providers() if item.id == connection.provider)
    if not provider.available:
        raise AiError(
            503, "This CLI is not installed or not signed in on this machine."
        )
