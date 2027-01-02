from typing import Annotated

from fastapi import Depends, FastAPI, Header, Request
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .errors import AiError
from .prompts import (
    ANSWER_SYSTEM,
    QUERIES_SYSTEM,
    answer_prompt,
    parse_queries,
    queries_prompt,
)
from .providers import ask, check, list_providers
from .schemas import (
    AnswerRequest,
    AnswerResponse,
    Connection,
    ModelId,
    ProviderId,
    ProvidersResponse,
    QueriesRequest,
    QueriesResponse,
)

app = FastAPI(title="study-ai")
# Stops a website from reaching this service through a domain that resolves to 127.0.0.1
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["localhost", "127.0.0.1", "host.docker.internal"],
)


@app.middleware("http")
async def refuse_browsers(request: Request, call_next):
    # Only the Docmost server calls this API; browsers add Origin to every cross-site POST
    if "origin" in request.headers:
        return JSONResponse({"detail": "Browser requests are not allowed"}, 403)
    return await call_next(request)


@app.exception_handler(AiError)
async def on_ai_error(_request: Request, error: AiError) -> JSONResponse:
    return JSONResponse({"detail": error.message}, error.status)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def read_connection(
    x_ai_provider: Annotated[ProviderId, Header()] = "claude-cli",
    x_ai_model: Annotated[ModelId | None, Header()] = None,
    x_ai_key: Annotated[str | None, Header()] = None,
) -> Connection:
    return Connection(provider=x_ai_provider, model=x_ai_model, api_key=x_ai_key)


ChosenConnection = Annotated[Connection, Depends(read_connection)]


# Plain functions run in a thread pool, so waiting for an answer does not block the server
@app.get("/v1/providers")
def get_providers() -> ProvidersResponse:
    return ProvidersResponse(providers=list_providers())


@app.post("/v1/check", status_code=204)
def check_connection(connection: ChosenConnection) -> None:
    check(connection)


@app.post("/v1/queries")
def create_queries(
    body: QueriesRequest, connection: ChosenConnection
) -> QueriesResponse:
    prompt = queries_prompt(body.question, body.history)
    reply = ask(connection, "search", QUERIES_SYSTEM, prompt)
    return QueriesResponse(queries=parse_queries(reply.text), usage=reply.usage)


@app.post("/v1/answers")
def create_answer(body: AnswerRequest, connection: ChosenConnection) -> AnswerResponse:
    prompt = answer_prompt(body.question, body.history, body.sources)
    reply = ask(connection, "answer", ANSWER_SYSTEM, prompt)
    return AnswerResponse(answer=reply.text, usage=reply.usage)
