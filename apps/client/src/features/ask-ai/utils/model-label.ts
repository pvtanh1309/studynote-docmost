import type {
  AiProvider,
  AskAiSettings,
} from "@/features/ask-ai/services/ask-ai-service.ts";

export const PROVIDER_NAMES: Record<AiProvider, string> = {
  "claude-cli": "Claude Code",
  "codex-cli": "Codex",
  "anthropic-api": "Claude API",
  "gemini-api": "Gemini API",
  "deepseek-api": "DeepSeek API",
};

/** For example "Claude Code · Claude Sonnet". */
export function getModelLabel({ provider, model, providers }: AskAiSettings) {
  const info = providers.find(({ id }) => id === provider);
  const modelId = model ?? info?.defaultModel;
  const name = info?.models.find(({ id }) => id === modelId)?.name ?? modelId;
  return [PROVIDER_NAMES[provider], name].filter(Boolean).join(" · ");
}
