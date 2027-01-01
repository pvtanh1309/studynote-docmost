import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Loader,
  Paper,
  Portal,
  Stack,
  Text,
  Textarea,
  Title,
  Tooltip,
} from "@mantine/core";
import {
  IconCoins,
  IconMessagePlus,
  IconSend,
  IconSettings,
  IconX,
} from "@tabler/icons-react";
import { useAtom } from "jotai";
import { KeyboardEvent, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { askAiDraftAtom } from "@/features/ask-ai/atoms/ask-ai-atoms.ts";
import type { AskAiMessage as Message } from "@/features/ask-ai/services/ask-ai-service.ts";
import { AskAiMessage } from "./ask-ai-message.tsx";
import classes from "./ask-ai.module.css";

type AskAiWindowProps = {
  messages: Message[];
  isPending: boolean;
  error: string | null;
  isPageOpen: boolean;
  modelLabel: string | null;
  onAsk: (question: string) => void;
  onRetry: () => void;
  onNewChat: () => void;
  onOpenSettings: () => void;
  onOpenUsage: () => void;
  onClose: () => void;
};

export function AskAiWindow({
  messages,
  isPending,
  error,
  isPageOpen,
  modelLabel,
  onAsk,
  onRetry,
  onNewChat,
  onOpenSettings,
  onOpenUsage,
  onClose,
}: AskAiWindowProps) {
  const { t } = useTranslation();
  const [question, setQuestion] = useAtom(askAiDraftAtom);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, isPending, error]);

  const send = () => {
    if (!question.trim() || isPending) return;
    onAsk(question.trim());
    setQuestion("");
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    // Enter also confirms a word in some input methods
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      send();
    }
  };

  return (
    <Portal>
      <Paper
        role="dialog"
        aria-label={t("Ask AI")}
        withBorder
        shadow="lg"
        radius="md"
        className={`${classes.window} print-hide`}
        onKeyDown={(event) =>
          event.key === "Escape" && !event.nativeEvent.isComposing && onClose()
        }
      >
        <Group justify="space-between" className={classes.header}>
          <Title order={2} size="h6" fw={500}>
            {t("Ask AI")}
          </Title>
          <Group gap={4}>
            <Tooltip label={t("New chat")} withArrow>
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={t("New chat")}
                onClick={onNewChat}
              >
                <IconMessagePlus size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t("Close")} withArrow>
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={t("Close")}
                onClick={onClose}
              >
                <IconX size={18} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>

        <div ref={listRef} className={classes.messages} aria-live="polite">
          <Stack gap="md">
            {messages.length === 0 && (
              <Text size="sm" c="dimmed">
                {t(
                  "Ask a question about your notes and attached files. Answers link to their sources.",
                )}
              </Text>
            )}
            {messages.map((message, index) => (
              <AskAiMessage key={index} message={message} />
            ))}
            {isPending && (
              <Group gap="xs">
                <Loader size="xs" />
                <Text size="sm" c="dimmed">
                  {t("Reading your notes...")}
                </Text>
              </Group>
            )}
            {error && (
              <Alert color="red" variant="light">
                <Text size="sm">{error}</Text>
                <Button
                  size="compact-sm"
                  variant="light"
                  mt="xs"
                  onClick={() => {
                    // the button disappears, so keep the focus in the window
                    inputRef.current?.focus();
                    onRetry();
                  }}
                >
                  {t("Try again")}
                </Button>
              </Alert>
            )}
          </Stack>
        </div>

        <div className={classes.form}>
          <Group gap="xs" align="flex-end" wrap="nowrap">
            <Textarea
              ref={inputRef}
              style={{ flex: 1 }}
              aria-label={t("Your question")}
              placeholder={
                isPageOpen
                  ? t("Ask about this page or all your notes")
                  : t("Ask about your notes")
              }
              autosize
              minRows={1}
              maxRows={6}
              maxLength={2000}
              autoFocus
              value={question}
              onChange={(event) => setQuestion(event.currentTarget.value)}
              onKeyDown={handleKeyDown}
            />
            <ActionIcon
              size="lg"
              aria-label={t("Send")}
              disabled={!question.trim() || isPending}
              onClick={send}
            >
              <IconSend size={18} />
            </ActionIcon>
          </Group>
          <Group justify="space-between" gap="xs" mt={6}>
            <Button
              variant="subtle"
              color="gray"
              size="compact-xs"
              leftSection={<IconSettings size={14} />}
              onClick={onOpenSettings}
            >
              {modelLabel ?? t("AI model")}
            </Button>
            <Button
              variant="subtle"
              color="gray"
              size="compact-xs"
              leftSection={<IconCoins size={14} />}
              onClick={onOpenUsage}
            >
              {t("Tokens and cost")}
            </Button>
          </Group>
        </div>
      </Paper>
    </Portal>
  );
}
