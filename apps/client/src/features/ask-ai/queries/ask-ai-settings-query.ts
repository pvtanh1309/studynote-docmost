import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getAskAiSettings,
  removeAskAiKey,
  updateAskAiSettings,
} from "@/features/ask-ai/services/ask-ai-service.ts";

const SETTINGS_KEY = ["ask-ai-settings"];

export function useAskAiSettingsQuery(enabled: boolean) {
  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: getAskAiSettings,
    enabled,
    // the window should say that the service is off without waiting for retries
    retry: false,
  });
}

export function useUpdateAskAiSettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateAskAiSettings,
    onSuccess: (settings) => queryClient.setQueryData(SETTINGS_KEY, settings),
  });
}

export function useRemoveAskAiKeyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: removeAskAiKey,
    onSuccess: (settings) => queryClient.setQueryData(SETTINGS_KEY, settings),
  });
}
