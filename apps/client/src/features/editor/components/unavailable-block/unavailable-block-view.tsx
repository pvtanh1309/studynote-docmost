import { NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import { Paper, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";

// Imported pages can hold blocks this edition cannot show. Keeping the node
// means editing the rest of the page does not delete them.
export default function UnavailableBlockView({ selected }: NodeViewProps) {
  const { t } = useTranslation();

  return (
    <NodeViewWrapper data-drag-handle>
      <Paper withBorder p="sm" bg={selected ? "var(--mantine-color-default-hover)" : undefined}>
        <Text size="sm" c="dimmed">
          {t("This block is not available in this edition.")}
        </Text>
      </Paper>
    </NodeViewWrapper>
  );
}
