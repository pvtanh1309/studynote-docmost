import { isCloud } from "@/lib/config";
import { isIntegrationInstalled } from "@/features/integration/utils/installed-integrations";
import type { CloudStorageProvider } from "@docmost/editor-ext";

export function canInsertStorage(provider: CloudStorageProvider) {
  return (
    !isCloud() &&
    isIntegrationInstalled(provider)
  );
}
