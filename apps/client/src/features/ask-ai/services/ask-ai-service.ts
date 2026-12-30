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
