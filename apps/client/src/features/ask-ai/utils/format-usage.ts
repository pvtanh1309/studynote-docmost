import type {
  AiProvider,
  AskAiUsage,
} from "@/features/ask-ai/services/ask-ai-service.ts";

const SMALLEST_COST = 0.0001;

const costFormat = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  // one question often costs less than a cent
  maximumFractionDigits: 4,
});

export function formatCost(cost: number): string {
  return cost > 0 && cost < SMALLEST_COST
    ? `<${costFormat.format(SMALLEST_COST)}`
    : costFormat.format(cost);
}

export const formatTokens = (tokens: number) => tokens.toLocaleString("en-US");

/** The CLIs use a subscription, so their cost is never billed. */
export const isSubscription = (provider: AiProvider) =>
  provider.endsWith("-cli");

/** Text under an answer, for example "1,234 tokens · $0.0021". */
export function getUsageLabel(
  { provider, tokens, costUsd }: AskAiUsage,
  t: (key: string, values?: Record<string, string>) => string,
): string {
  const values = { tokens: formatTokens(tokens) };
  if (costUsd === null) return t("{{tokens}} tokens", values);
  const cost = formatCost(costUsd);
  return isSubscription(provider)
    ? t("{{tokens}} tokens · worth {{cost}}, covered by your subscription", {
        ...values,
        cost,
      })
    : t("{{tokens}} tokens · about {{cost}}", { ...values, cost });
}
