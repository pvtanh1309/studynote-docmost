import {
  Alert,
  Button,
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
  useRemoveAskAiKeyMutation,
  useUpdateAskAiSettingsMutation,
} from "@/features/ask-ai/queries/ask-ai-settings-query.ts";
import type {
  AiProvider,
  ApiKeyProvider,
  AskAiSettings,
} from "@/features/ask-ai/services/ask-ai-service.ts";
import { PROVIDER_NAMES } from "@/features/ask-ai/utils/model-label.ts";

const COMPANIES: Record<AiProvider, string> = {
  "claude-cli": "Anthropic",
  "codex-cli": "OpenAI",
  "anthropic-api": "Anthropic",
  "gemini-api": "Google",
  "deepseek-api": "DeepSeek",
};
const KEY_PROVIDERS: { value: ApiKeyProvider; label: string }[] = [
  { value: "anthropic-api", label: "Claude" },
  { value: "gemini-api", label: "Gemini" },
  { value: "deepseek-api", label: "DeepSeek" },
];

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
  const removeKey = useRemoveAskAiKeyMutation();

  const keyName = KEY_PROVIDERS.find(({ value }) => value === provider)?.label;
  const usesKey = !!keyName;
  const hasSavedKey = settings.savedKeys.includes(provider);
  const shownError = error ?? removeKey.error;
  const info = settings.providers.find(({ id }) => id === provider);
  const isMissing = !info?.available;

  const chooseProvider = (value: AiProvider) => {
    setProvider(value);
    setModel(value === settings.provider ? settings.model : null);
    // a key must never reach another company
    setApiKey("");
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    mutate(
      {
        provider,
        model,
        ...(usesKey && apiKey.trim() && { apiKey: apiKey.trim() }),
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
                ? (KEY_PROVIDERS.find(({ value: id }) =>
                    settings.savedKeys.includes(id),
                  )?.value ?? "anthropic-api")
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
              description={t("Billed per use. Gemini also has a free tier")}
            />
            <Radio
              value="cli"
              label={t("Claude Code or Codex on this computer")}
              description={t("Uses the subscription you are signed in with")}
            />
          </Stack>
        </Radio.Group>

        {usesKey ? (
          <>
            <Select
              label={t("Company")}
              data={KEY_PROVIDERS}
              allowDeselect={false}
              value={provider}
              onChange={(value) => chooseProvider(value as AiProvider)}
            />
            <PasswordInput
              label={t("{{name}} API key", { name: keyName })}
              placeholder={
                hasSavedKey ? t("Saved. Enter a new key to replace it") : ""
              }
              autoComplete="off"
              required={!hasSavedKey}
              value={apiKey}
              onChange={(event) => setApiKey(event.currentTarget.value)}
            />
            {hasSavedKey && provider !== settings.provider && (
              <Button
                variant="subtle"
                color="red"
                size="compact-sm"
                style={{ alignSelf: "flex-start" }}
                loading={removeKey.isPending}
                onClick={() => removeKey.mutate(provider as ApiKeyProvider)}
              >
                {t("Remove the saved API key")}
              </Button>
            )}
          </>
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
            { company: COMPANIES[provider] },
          )}
          {provider === "gemini-api" &&
            ` ${t("Flash-Lite, Flash and Helium work on the free tier, where Google may use what you send to improve its products.")}`}
          {provider === "deepseek-api" &&
            ` ${t("DeepSeek stores data in China and may use it to train its models.")}`}
        </Text>

        {shownError && (
          <Alert color="red" variant="light">
            {getErrorMessage(shownError) ??
              t("The AI service could not answer")}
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
