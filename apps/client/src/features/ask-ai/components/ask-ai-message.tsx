import { Anchor, Group, Stack, Text } from "@mantine/core";
import { IconFileText, IconPaperclip } from "@tabler/icons-react";
import { MouseEvent, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import type { AskAiMessage as Message } from "@/features/ask-ai/services/ask-ai-service.ts";
import {
  getSourceUrl,
  renderAnswer,
} from "@/features/ask-ai/utils/render-answer.ts";
import { getUsageLabel } from "@/features/ask-ai/utils/format-usage.ts";
import classes from "./ask-ai.module.css";

export function AskAiMessage({ message }: { message: Message }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { role, content, sources = [], usage } = message;
  const html = useMemo(
    () => (role === "assistant" ? renderAnswer(content, sources) : ""),
    [role, content, sources],
  );

  if (role === "user") return <div className={classes.question}>{content}</div>;

  // the citations are plain HTML, so open them without reloading the app
  const openCitation = (event: MouseEvent) => {
    const link = (event.target as Element).closest("a");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    navigate(link.getAttribute("href"));
  };

  return (
    <div>
      <div
        className={classes.answer}
        onClick={openCitation}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {sources.length > 0 && (
        <Stack gap={4} mt="xs">
          <Text size="xs" c="dimmed" fw={500}>
            {t("Sources")}
          </Text>
          {sources.map((source) => {
            const Icon =
              source.type === "attachment" ? IconPaperclip : IconFileText;
            return (
              <Anchor
                key={source.id}
                component={Link}
                to={getSourceUrl(source)}
                size="xs"
              >
                <Group gap={6} wrap="nowrap">
                  <span>[{source.id}]</span>
                  <Icon size={14} style={{ flexShrink: 0 }} />
                  <Text size="xs" truncate>
                    {source.type === "attachment"
                      ? `${source.title} · ${source.pageTitle}`
                      : source.title}
                  </Text>
                </Group>
              </Anchor>
            );
          })}
        </Stack>
      )}
      {usage && (
        <Text size="xs" c="dimmed" mt="xs">
          {getUsageLabel(usage, t)}
        </Text>
      )}
    </div>
  );
}
