import { useQuery } from "@tanstack/react-query";
import { getAskAiUsage } from "@/features/ask-ai/services/ask-ai-service.ts";

export type UsagePeriod = "today" | "month" | "all";

/** In the time zone of the user, which the server does not know. */
function getStart(period: UsagePeriod): string | undefined {
  if (period === "all") return undefined;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (period === "month") start.setDate(1);
  return start.toISOString();
}

export function useAskAiUsageQuery(period: UsagePeriod) {
  return useQuery({
    queryKey: ["ask-ai-usage", period],
    queryFn: () => getAskAiUsage(getStart(period)),
    // every question changes it
    refetchOnMount: "always",
  });
}
