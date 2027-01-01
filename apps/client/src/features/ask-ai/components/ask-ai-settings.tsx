import {
  Alert,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  PasswordInput,
  Radio,
  Select,
  Stack,
  Text,
} from "@mantine/core";
import { FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useAskAiSettingsQuery,
  useUpdateAskAiSettingsMutation,
} from "@/features/ask-ai/queries/ask-ai-settings-query.ts";
import type {
  AiProvider,
  AskAiSettings,
} from "@/features/ask-ai/services/ask-ai-service.ts";
import { PROVIDER_NAMES } from "@/features/ask-ai/utils/model-label.ts";

const getErrorMessage = (error: Error): string | undefined => {
  const message = error["response"]?.data?.message;
  return Array.isArray(message) ? message[0] : message;
};

type AskAiSettingsModalProps = { opened: boolean; onClose: () => void };

export function AskAiSettingsModal({
  opened,
  onClose,
}: AskAiSettingsModalProps) {
  const { t } = useTranslation();
  const { data, error, isFetching, refetch } = useAskAiSettingsQuery(opened);

  return (
    <Modal opened={opened} onClose={onClose} title={t("AI model")} centered>
      {data ? (
        <SettingsForm settings={data} onClose={onClose} />
      ) : error && !isFetching ? (
        <Alert color="red" variant="light">
          <Text size="sm">
            {getErrorMessage(error) ?? t("The AI service could not answer")}
          </Text>
          <Button
            size="compact-sm"
            variant="light"
            mt="xs"
            onClick={() => refetch()}
          >
            {t("Try again")}
          </Button>
        </Alert>
      ) : (
        <Loader size="sm" />
      )}
    </Modal>
  );
}

function SettingsForm({
  settings,
  onClose,
}: {
  settings: AskAiSettings;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { mutate, isPending, error } = useUpdateAskAiSettingsMutation();
  const [provider, setProvider] = useState(settings.provider);
  const [model, setModel] = useState(settings.model);
  const [apiKey, setApiKey] = useState("");
  const [removeApiKey, setRemoveApiKey] = useState(false);

  const usesKey = provider === "anthropic-api";
  const info = settings.providers.find(({ id }) => id === provider);
  const isMissing = !info?.available;

  const chooseProvider = (value: AiProvider) => {
    setProvider(value);
    setModel(value === settings.provider ? settings.model : null);
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    mutate(
      {
        provider,
        model,
        ...(usesKey && apiKey.trim() && { apiKey: apiKey.trim() }),
        ...(!usesKey && removeApiKey && { removeApiKey }),
      },
      { onSuccess: onClose },
    );
  };

  return (
    <form onSubmit={save}>
      <Stack gap="md">
        <Radio.Group
          label={t("Connection")}
          value={usesKey ? "key" : "cli"}
          onChange={(value) =>
            chooseProvider(
              value === "key"
                ? "anthropic-api"
                : settings.provider === "codex-cli"
                  ? "codex-cli"
                  : "claude-cli",
            )
          }
        >
          <Stack gap="xs" mt="xs">
            <Radio
              value="key"
              label={t("API key")}
              description={t("Billed per use by Anthropic")}
            />
            <Radio
              value="cli"
              label={t("Claude Code or Codex on this computer")}
              description={t("Uses the subscription you are signed in with")}
            />
          </Stack>
        </Radio.Group>

        {usesKey ? (
          <PasswordInput
            label={t("Claude API key")}
            placeholder={
              settings.hasApiKey
                ? t("Saved. Enter a new key to replace it")
                : "sk-ant-..."
            }
            autoComplete="off"
            required={!settings.hasApiKey}
            value={apiKey}
            onChange={(event) => setApiKey(event.currentTarget.value)}
          />
        ) : (
          <Select
            label={t("Program")}
            data={(["claude-cli", "codex-cli"] as const).map((id) => ({
              value: id,
              label: PROVIDER_NAMES[id],
            }))}
            allowDeselect={false}
            value={provider}
            onChange={(value) => chooseProvider(value as AiProvider)}
          />
        )}

        {isMissing ? (
          <Text size="sm" c="red">
            {t(
              "This program is not installed or not signed in on the computer that runs study-ai.",
            )}
          </Text>
        ) : (
          <Select
            label={t("Model")}
            data={info.models.map(({ id, name }) => ({
              value: id,
              label: name,
            }))}
            allowDeselect={false}
            value={model ?? info.defaultModel}
            onChange={(value) => setModel(value as string)}
          />
        )}

        <Text size="xs" c="dimmed">
          {t(
            "Your question and the matching parts of your notes are sent to {{company}}.",
            { company: provider === "codex-cli" ? "OpenAI" : "Anthropic" },
          )}
        </Text>

        {!usesKey && settings.hasApiKey && (
          <Checkbox
            label={t("Remove the saved API key")}
            checked={removeApiKey}
            onChange={(event) => setRemoveApiKey(event.currentTarget.checked)}
          />
        )}

        {error && (
          <Alert color="red" variant="light">
            {getErrorMessage(error) ?? t("The AI service could not answer")}
          </Alert>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" loading={isPending} disabled={isMissing}>
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
