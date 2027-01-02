# study-ai

Answers questions about study notes, with citations. It is the AI service behind
the "Ask AI" window in Docmost. It lives in this repository and runs on its own.

```text
Docmost server ── question ──────────────► /v1/queries ─► AI model ─► search words
      │ searches pages and attachments the user may read
      └──────── question + passages ─────► /v1/answers ─► AI model ─► cited answer
```

Docmost does the searching because it knows who may read what. This service
never opens the database.

## Run

Requires [uv](https://docs.astral.sh/uv/) and the
[Claude CLI](https://code.claude.com/docs), signed in on the same machine
(run `claude` once). The Codex CLI (`codex login`) and
an API key for Claude, Gemini or DeepSeek work too.

Start it from the `study-ai` folder:

```sh
uv run uvicorn study_ai.main:app --port 8100
```

Then set `STUDY_AI_URL` for Docmost: `http://localhost:8100`, or
`http://host.docker.internal:8100` when Docmost runs in Docker Desktop.

| Variable | Default | Purpose |
|---|---|---|
| `STUDY_AI_SEARCH_MODEL` | `haiku` | Claude CLI model that turns a question into search words |
| `STUDY_AI_ANSWER_MODEL` | `sonnet` | Claude CLI model that answers when Docmost names none |

## Providers

Docmost chooses the provider with each request:

| Header | Value |
|---|---|
| `X-AI-Provider` | `claude-cli` (default), `codex-cli`, `anthropic-api`, `gemini-api` or `deepseek-api` |
| `X-AI-Model` | Model for the answer, from `GET /v1/providers` |
| `X-AI-Key` | API key, only for the providers that end in `-api`. It is never stored or logged |

## Tokens and cost

Each answer comes with the tokens it used and their list price in US dollars, from
[prices.py](study_ai/prices.py). It is an estimate: free tiers, discounts and taxes are
not known here, and answers that fail are not counted. For the CLIs it is what the same
tokens would cost through the API. When a company changes its prices, update that file.

## Security

- For personal use on your own machine: the CLIs use your own login, so do not
  deploy it to a server or offer it to other people.
- It listens on 127.0.0.1 and refuses requests from browsers and unknown hosts.
- Claude runs without tools, MCP servers or user settings, because notes are
  untrusted text. Codex cannot drop every tool, so the ones that read files, run
  commands or use the web are off and its sandbox is read-only.
- The question and the matching passages are sent to the chosen company: Anthropic,
  OpenAI, Google or DeepSeek. On Gemini's free tier Google may use them to improve its
  products. DeepSeek stores data in China and may train on it.

## Test

```sh
uv run pytest
uv run ruff check .
```
