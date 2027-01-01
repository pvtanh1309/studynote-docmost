import api from "@/lib/api-client";

export type AskAiSource = {
  id: number;
  type: "page" | "attachment";
  title: string;
  pageSlugId: string;
  pageTitle: string;
  spaceSlug: string;
};

export type AskAiMessage = {
  role: "user" | "assistant";
  content: string;
  sources?: AskAiSource[];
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
};

export async function askAi(params: AskAiParams): Promise<AskAiAnswer> {
  const req = await api.post<AskAiAnswer>("/ask-ai", params);
  return req.data;
}

export type AiProvider = "claude-cli" | "codex-cli" | "anthropic-api";

export type AskAiSettings = {
  provider: AiProvider;
  // null for the default of the provider
  model: string | null;
  hasApiKey: boolean;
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
  removeApiKey?: boolean;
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
