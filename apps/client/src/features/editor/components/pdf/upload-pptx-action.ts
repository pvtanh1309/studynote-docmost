import { handlePdfUpload, UploadTarget } from "@docmost/editor-ext";
import { notifications } from "@mantine/notifications";
import {
  convertToPdf,
  uploadFile,
} from "@/features/page/services/page-service.ts";
import { getFileUploadSizeLimit } from "@/lib/config.ts";
import { formatBytes } from "@/lib";
import i18n from "@/i18n.ts";

// Browsers cannot display PowerPoint files, so the slides are embedded as a PDF
export const uploadPptxAction = handlePdfUpload({
  onUpload: async (file: File, uploadTarget: UploadTarget): Promise<any> => {
    try {
      const pdf = await convertToPdf(file);
      const name = file.name.replace(/\.pptx$/i, ".pdf");
      return await uploadFile(
        new File([pdf], name, { type: "application/pdf" }),
        uploadTarget,
      );
    } catch (err) {
      notifications.show({
        color: "red",
        message:
          err?.response?.data?.message ??
          i18n.t("Failed to embed the PowerPoint file"),
      });
      throw err;
    }
  },
  validateFn: (file) => {
    if (!file.name.toLowerCase().endsWith(".pptx")) {
      return false;
    }

    if (file.size > getFileUploadSizeLimit()) {
      notifications.show({
        color: "red",
        message: i18n.t("File exceeds the {{limit}} attachment limit", {
          limit: formatBytes(getFileUploadSizeLimit()),
        }),
      });
      return false;
    }
    return true;
  },
});
