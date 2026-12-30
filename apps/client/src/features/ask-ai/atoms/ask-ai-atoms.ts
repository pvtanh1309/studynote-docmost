import { atom } from "jotai";
import type { AskAiMessage } from "@/features/ask-ai/services/ask-ai-service.ts";

type AskAiChat = {
  id: number;
  messages: AskAiMessage[];
  isPending: boolean;
  error: string | null;
};

export const createChat = (id: number): AskAiChat => ({
  id,
  messages: [],
  isPending: false,
  error: null,
});

// Kept outside the header, which some navigations and errors remount
export const askAiChatAtom = atom<AskAiChat>(createChat(0));
export const askAiDraftAtom = atom("");
export const askAiOpenAtom = atom(false);
