import { ActionIcon, Tooltip, UnstyledButton } from "@mantine/core";
import { IconSparkles } from "@tabler/icons-react";
import { useAtom } from "jotai";
import { MouseEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { matchPath, useLocation } from "react-router-dom";
import {
  askAiChatAtom,
  askAiOpenAtom,
  createChat,
} from "@/features/ask-ai/atoms/ask-ai-atoms.ts";
import { useAskAiSettingsQuery } from "@/features/ask-ai/queries/ask-ai-settings-query.ts";
import {
  askAi,
  type AskAiMessage,
} from "@/features/ask-ai/services/ask-ai-service.ts";
import { getModelLabel } from "@/features/ask-ai/utils/model-label.ts";
import useUserRole from "@/hooks/use-user-role.tsx";
import { extractPageSlugId } from "@/lib";
import { AskAiSettingsModal } from "./ask-ai-settings.tsx";
import { AskAiUsageModal } from "./ask-ai-usage.tsx";
import { AskAiWindow } from "./ask-ai-window.tsx";

const HISTORY_LENGTH = 6;
const MAX_HISTORY_CONTENT = 4000;

/** Header button and chat window. */
export function AskAi({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { isOwner } = useUserRole();
  const { pathname } = useLocation();
  const [isOpen, setIsOpen] = useAtom(askAiOpenAtom);
  const [chat, setChat] = useAtom(askAiChatAtom);
  const opener = useRef<HTMLButtonElement>(null);
  const { messages, isPending, error } = chat;
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isUsageOpen, setIsUsageOpen] = useState(false);
  const { data: settings } = useAskAiSettingsQuery(isOpen && isOwner);

  // the server only answers the owner, whose login or API key it uses
  if (!isOwner) return null;

  const pageSlug = matchPath("/s/:spaceSlug/p/:pageSlug", pathname)?.params
    .pageSlug;

  const send = async (
    question: string,
    previous: AskAiMessage[],
    pageId?: string,
  ) => {
    // an answer that arrives after "New chat" belongs to the old chat
    const update = (change: Partial<typeof chat>, answer?: AskAiMessage) =>
      setChat((current) =>
        current.id === chat.id
          ? {
              ...current,
              ...change,
              messages: answer
                ? [...current.messages, answer]
                : current.messages,
            }
          : current,
      );

    setChat({
      id: chat.id,
      messages: [...previous, { role: "user", content: question, pageId }],
      isPending: true,
      error: null,
    });
    try {
      const { answer, sources, usage } = await askAi({
        question,
        pageId,
        history: previous.slice(-HISTORY_LENGTH).map(({ role, content }) => ({
          role,
          content: content.slice(0, MAX_HISTORY_CONTENT),
        })),
      });
      update(
        { isPending: false },
        {
          role: "assistant",
          content: answer ?? t("No notes or files match this question."),
          sources,
          usage,
        },
      );
    } catch (err) {
      update({
        isPending: false,
        error:
          err["response"]?.data?.message ??
          t("The AI service could not answer"),
      });
    }
  };

  const retry = () => {
    const failed = messages[messages.length - 1];
    send(failed.content, messages.slice(0, -1), failed.pageId);
  };

  const close = () => {
    setIsOpen(false);
    opener.current?.focus();
  };

  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    opener.current = event.currentTarget;
    setIsOpen((open) => !open);
  };

  return (
    <>
      <UnstyledButton
        className={className}
        visibleFrom="sm"
        aria-expanded={isOpen}
        onClick={toggle}
      >
        {t("Ask AI")}
      </UnstyledButton>
      <Tooltip label={t("Ask AI")} openDelay={250} withArrow>
        <ActionIcon
          variant="subtle"
          color="dark"
          size="sm"
          hiddenFrom="sm"
          aria-label={t("Ask AI")}
          aria-expanded={isOpen}
          onClick={toggle}
        >
          <IconSparkles size={20} stroke={2} />
        </ActionIcon>
      </Tooltip>
      {isOpen && (
        <AskAiWindow
          messages={messages}
          isPending={isPending}
          error={error}
          isPageOpen={!!pageSlug}
          modelLabel={settings ? getModelLabel(settings) : null}
          onAsk={(question) =>
            // a question that failed has no answer, so it is not part of the chat
            send(
              question,
              error ? messages.slice(0, -1) : messages,
              pageSlug && extractPageSlugId(pageSlug),
            )
          }
          onRetry={retry}
          onNewChat={() => setChat(createChat(chat.id + 1))}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenUsage={() => setIsUsageOpen(true)}
          onClose={close}
        />
      )}
      {/* outside the window, which closes on Escape */}
      <AskAiSettingsModal
        opened={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />
      <AskAiUsageModal
        opened={isUsageOpen}
        onClose={() => setIsUsageOpen(false)}
      />
    </>
  );
}
