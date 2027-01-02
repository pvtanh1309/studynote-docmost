"""Turns token counts into US dollars.

List prices per million tokens, read on 2027-01-01. Free tiers, discounts and taxes are not
known here, so the results are estimates. Sources:
https://platform.claude.com/docs/en/about-claude/pricing
https://ai.google.dev/gemini-api/docs/pricing
https://api-docs.deepseek.com/quick_start/pricing
https://developers.openai.com/api/docs/pricing
"""

from datetime import UTC, datetime
from typing import NamedTuple


class Price(NamedTuple):
    input: float
    cached_input: float
    output: float


PRICES = {
    "claude-haiku-5-5": Price(0.10, 0.01, 0.50),
    "claude-sonnet-5-6": Price(2.00, 0.10, 10.00),
    "claude-opus-5-6": Price(4.00, 0.20, 20.00),
    "gemini-3.5-flash-lite": Price(0.30, 0.03, 2.50),
    "gemini-3.8-flash": Price(1.50, 0.15, 7.50),
    "gemini-helium": Price(1.50, 0.075, 7.50),
    "gemini-4-neon": Price(3.00, 0.15, 15.00),
    "gemini-4-carbon": Price(4.00, 0.20, 20.00),
    "gpt-5.6-luna": Price(0.20, 0.02, 1.20),
    "gpt-6-luna": Price(0.10, 0.01, 0.50),
    # Busy hours; the other hours cost half
    "deepseek-flash": Price(0.30, 0.006, 1.20),
    "deepseek-v4-pro": Price(1.32, 0.044, 3.96),
}


def _is_deepseek_busy(now: datetime) -> bool:
    # Chinese public holidays are cheaper too, but they are not worth a calendar
    return now.weekday() < 5 and (1 <= now.hour < 4 or 6 <= now.hour < 10)


def get_cost(
    model: str,
    input_tokens: int,
    cached_input_tokens: int,
    output_tokens: int,
    now: datetime | None = None,
) -> float | None:
    """`input_tokens` includes the cached ones. Returns None when the price is not known."""
    price = PRICES.get(model)
    if not price:
        return None
    cost = (
        (input_tokens - cached_input_tokens) * price.input
        + cached_input_tokens * price.cached_input
        + output_tokens * price.output
    ) / 1_000_000
    if model.startswith("deepseek-") and not _is_deepseek_busy(
        now or datetime.now(UTC)
    ):
        cost /= 2
    return cost
