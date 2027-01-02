"""Runs the command line tools that answer prompts."""

import logging
import os
import shutil
import signal
import subprocess
from threading import BoundedSemaphore

from .errors import AiError

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 90
# Every call starts a process and uses the same subscription
_slots = BoundedSemaphore(2)


def _stop(process: subprocess.Popen) -> None:
    # npm installs a wrapper script, and killing only that leaves the real program running
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(process.pid)],
            capture_output=True,
            check=False,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
    else:
        os.killpg(process.pid, signal.SIGKILL)
    process.communicate()


def execute(
    command: list[str], prompt: str, folder: str, env: dict[str, str], timeout: float
) -> tuple[int, str, str]:
    """Returns the exit code, stdout and stderr."""
    process = subprocess.Popen(
        command,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        encoding="utf-8",
        errors="replace",
        cwd=folder,
        env=env,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        start_new_session=os.name != "nt",
    )
    try:
        stdout, stderr = process.communicate(prompt, timeout=timeout)
    except BaseException:
        _stop(process)
        raise
    return process.returncode, stdout, stderr


def find(name: str, program: str) -> str:
    executable = shutil.which(program)
    if not executable:
        raise AiError(503, f"The {name} CLI is not installed.")
    return executable


def run_cli(
    name: str, command: list[str], prompt: str, folder: str, env: dict[str, str]
) -> tuple[int, str, str]:
    if not _slots.acquire(timeout=TIMEOUT_SECONDS):
        raise AiError(503, f"{name} is busy. Try again in a moment.")
    try:
        return execute(command, prompt, folder, env, TIMEOUT_SECONDS)
    except subprocess.TimeoutExpired as error:
        raise AiError(504, f"{name} took too long to answer.") from error
    except OSError as error:
        logger.error("%s CLI did not start: %s", name, error)
        raise AiError(503, f"The {name} CLI could not start.") from error
    finally:
        _slots.release()
