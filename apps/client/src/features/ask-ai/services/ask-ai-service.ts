import api from "@/lib/api-client";

export type AskAiSource = {
  id: number;
  type: "page" | "attachment";
  title: string;
  pageSlugId: string;
  pageTitle: string;
  spaceSlug: string;
};

export type AskAiUsage = {
  provider: AiProvider;
  tokens: number;
  // list price; null when it is not known
  costUsd: number | null;
};

export type AskAiMessage = {
  role: "user" | "assistant";
  content: string;
  sources?: AskAiSource[];
  usage?: AskAiUsage;
  // page that was open when the question was asked
  pageId?: string;
};

type AskAiParams = {
  question: string;
  pageId?: string;
  history: Pick<AskAiMessage, "role" | "content">[];
};

type AskAiAnswer = {
  // null when no note matches the question
  answer: string | null;
  sources: AskAiSource[];
  usage: AskAiUsage;
};

export async function askAi(params: AskAiParams): Promise<AskAiAnswer> {
  const req = await api.post<AskAiAnswer>("/ask-ai", params);
  return req.data;
}

export type ApiKeyProvider = "anthropic-api" | "gemini-api" | "deepseek-api";
export type AiProvider = "claude-cli" | "codex-cli" | ApiKeyProvider;

export type AskAiSettings = {
  provider: AiProvider;
  // null for the default of the provider
  model: string | null;
  savedKeys: AiProvider[];
  providers: {
    id: AiProvider;
    available: boolean;
    defaultModel: string | null;
    models: { id: string; name: string }[];
  }[];
};

export type UpdateAskAiSettings = Pick<AskAiSettings, "provider" | "model"> & {
  // left out to keep the saved key
  apiKey?: string;
};

export async function getAskAiSettings(): Promise<AskAiSettings> {
  const req = await api.post<AskAiSettings>("/ask-ai/settings");
  return req.data;
}

export async function updateAskAiSettings(
  data: UpdateAskAiSettings,
): Promise<AskAiSettings> {
  const req = await api.post<AskAiSettings>("/ask-ai/settings/update", data);
  return req.data;
}

export async function removeAskAiKey(
  provider: ApiKeyProvider,
): Promise<AskAiSettings> {
  const req = await api.post<AskAiSettings>("/ask-ai/settings/remove-key", {
    provider,
  });
  return req.data;
}

export type AskAiUsageRow = {
  provider: AiProvider;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  // calls without a known price, which costUsd leaves out
  unpricedCalls: number;
};

export async function getAskAiUsage(since?: string): Promise<AskAiUsageRow[]> {
  const req = await api.post<AskAiUsageRow[]>("/ask-ai/usage", { since });
  return req.data;
}
