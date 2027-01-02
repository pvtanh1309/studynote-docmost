from typing import Annotated, Literal

from pydantic import BaseModel, Field

from .prices import get_cost

Question = Annotated[str, Field(min_length=1, max_length=2_000)]
ProviderId = Literal[
    "claude-cli", "codex-cli", "anthropic-api", "gemini-api", "deepseek-api"
]
# Becomes a command line argument, so it cannot start with a dash or hold shell characters
ModelId = Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")]


class Connection(BaseModel):
    provider: ProviderId = "claude-cli"
    model: ModelId | None = None
    # Comes from a header, because validation errors repeat the body
    api_key: str | None = Field(default=None, repr=False)


class Model(BaseModel):
    id: str
    name: str


class Provider(BaseModel):
    id: ProviderId
    available: bool
    default_model: str | None
    models: list[Model]


class ProvidersResponse(BaseModel):
    providers: list[Provider]


class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4_000)


class Source(BaseModel):
    id: int
    title: str = Field(max_length=1_000)
    text: str = Field(max_length=20_000)
    currently_open: bool = False


class QueriesRequest(BaseModel):
    question: Question
    history: list[Message] = Field(default=[], max_length=10)


class Usage(BaseModel):
    model: str
    # Includes the cached ones
    input_tokens: int
    cached_input_tokens: int
    output_tokens: int
    # List price, also for the CLIs, whose subscription covers it. None when not known
    cost_usd: float | None

    @classmethod
    def priced(
        cls,
        model: str,
        input_tokens: int,
        cached_input_tokens: int,
        output_tokens: int,
    ) -> "Usage":
        return cls(
            model=model,
            input_tokens=input_tokens,
            cached_input_tokens=cached_input_tokens,
            output_tokens=output_tokens,
            cost_usd=get_cost(model, input_tokens, cached_input_tokens, output_tokens),
        )


class Reply(BaseModel):
    text: str
    usage: Usage


class QueriesResponse(BaseModel):
    queries: list[str]
    usage: Usage


class AnswerRequest(QueriesRequest):
    sources: list[Source] = Field(min_length=1, max_length=12)


class AnswerResponse(BaseModel):
    answer: str
    usage: Usage
