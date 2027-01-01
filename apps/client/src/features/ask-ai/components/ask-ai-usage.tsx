import {
  Alert,
  Group,
  Loader,
  Modal,
  SegmentedControl,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type UsagePeriod,
  useAskAiUsageQuery,
} from "@/features/ask-ai/queries/ask-ai-usage-query.ts";
import type { AskAiUsageRow } from "@/features/ask-ai/services/ask-ai-service.ts";
import {
  formatCost,
  formatTokens,
  isSubscription,
} from "@/features/ask-ai/utils/format-usage.ts";
import { PROVIDER_NAMES } from "@/features/ask-ai/utils/model-label.ts";

const sumCost = (rows: AskAiUsageRow[]) =>
  rows.reduce((total, { costUsd }) => total + costUsd, 0);

type AskAiUsageModalProps = { opened: boolean; onClose: () => void };

export function AskAiUsageModal({ opened, onClose }: AskAiUsageModalProps) {
  const { t } = useTranslation();

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Tokens and cost")}
      size="lg"
      centered
    >
      <Usage />
    </Modal>
  );
}

function Usage() {
  const { t } = useTranslation();
  const [period, setPeriod] = useState<UsagePeriod>("month");
  const { data: rows, isError } = useAskAiUsageQuery(period);

  return (
    <Stack gap="md">
      <SegmentedControl
        aria-label={t("Period")}
        value={period}
        onChange={(value) => setPeriod(value as UsagePeriod)}
        data={[
          { value: "today", label: t("Today") },
          { value: "month", label: t("This month") },
          { value: "all", label: t("All time") },
        ]}
      />
      {rows ? (
        <UsageTable rows={rows} />
      ) : isError ? (
        <Alert color="red" variant="light">
          {t("Could not load the usage")}
        </Alert>
      ) : (
        <Loader size="sm" />
      )}
    </Stack>
  );
}

function UsageTable({ rows }: { rows: AskAiUsageRow[] }) {
  const { t } = useTranslation();
  if (rows.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        {t("No questions in this period.")}
      </Text>
    );
  }

  const billed = rows.filter(({ provider }) => !isSubscription(provider));
  const covered = rows.filter(({ provider }) => isSubscription(provider));

  return (
    <>
      <Group grow align="flex-start">
        <Total label={t("API keys")} cost={sumCost(billed)} />
        <Total
          label={t("Covered by subscriptions, not billed")}
          cost={sumCost(covered)}
        />
      </Group>
      <Table.ScrollContainer minWidth={440}>
        <Table verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("Model")}</Table.Th>
              <Table.Th ta="right">{t("Tokens sent")}</Table.Th>
              <Table.Th ta="right">{t("Tokens received")}</Table.Th>
              <Table.Th ta="right">{t("Cost")}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((row) => (
              <Table.Tr key={`${row.provider} ${row.model}`}>
                <Table.Td>
                  {row.model}
                  <Text size="xs" c="dimmed">
                    {PROVIDER_NAMES[row.provider]}
                  </Text>
                </Table.Td>
                <Table.Td ta="right">{formatTokens(row.inputTokens)}</Table.Td>
                <Table.Td ta="right">{formatTokens(row.outputTokens)}</Table.Td>
                <Table.Td ta="right">
                  {row.unpricedCalls > 0
                    ? t("Unknown price")
                    : formatCost(row.costUsd)}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed">
        {t(
          "Estimated from list prices. A free tier costs nothing even though a price is shown here. Your bill from the AI company is what counts.",
        )}
      </Text>
    </>
  );
}

function Total({ label, cost }: { label: string; cost: number }) {
  return (
    <div>
      <Text size="xl" fw={600}>
        {formatCost(cost)}
      </Text>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
    </div>
  );
}
