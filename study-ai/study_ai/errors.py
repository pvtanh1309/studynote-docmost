class AiError(Exception):
    """A failure with a message that is safe and useful to show to the user."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def cli_error(name: str, command: str, output: str) -> AiError:
    text = output.lower()
    if "limit" in text:
        return AiError(429, f"The {name} usage limit is reached. Try again later.")
    if any(
        word in text
        for word in ("log in", "login", "logged", "authenticat", "oauth", "401")
    ):
        return AiError(503, f"{name} is signed out. Run `{command}` and sign in again.")
    if "model" in text and any(
        word in text for word in ("not supported", "not exist", "access")
    ):
        return AiError(502, f"{name} cannot use this model. Choose another one.")
    return AiError(502, f"{name} could not answer. Try again.")
