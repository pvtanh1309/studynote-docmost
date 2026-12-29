import { beforeEach, expect, it, vi } from "vitest";
import { notifications } from "@mantine/notifications";
import {
  convertToPdf,
  uploadFile,
} from "@/features/page/services/page-service.ts";
import { uploadPptxAction } from "./upload-pptx-action";

vi.mock("@docmost/editor-ext", () => ({
  handlePdfUpload: (options: unknown) => options,
}));
vi.mock("@/features/page/services/page-service.ts", () => ({
  convertToPdf: vi.fn(),
  uploadFile: vi.fn(),
}));
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));
vi.mock("@/lib/config.ts", () => ({ getFileUploadSizeLimit: () => 10 }));
vi.mock("@/i18n.ts", () => ({ default: { t: (key: string) => key } }));

const { onUpload, validateFn } = uploadPptxAction as any;

beforeEach(() => vi.clearAllMocks());

it("uploads the converted PDF under the name of the presentation", async () => {
  vi.mocked(convertToPdf).mockResolvedValue(new Blob(["%PDF"]));
  vi.mocked(uploadFile).mockResolvedValue({ id: "attachment-id" } as any);
  const pptx = new File(["slides"], "Bài 1.v2.PPTX");

  await expect(onUpload(pptx, { pageId: "page-id" })).resolves.toEqual({
    id: "attachment-id",
  });

  expect(convertToPdf).toHaveBeenCalledWith(pptx);
  const [pdf, target] = vi.mocked(uploadFile).mock.calls[0];
  expect([pdf.name, pdf.type, target]).toEqual([
    "Bài 1.v2.pdf",
    "application/pdf",
    { pageId: "page-id" },
  ]);
});

it("shows why the conversion failed and uploads nothing", async () => {
  const error = {
    response: { data: { message: "PowerPoint conversion is unavailable" } },
  };
  vi.mocked(convertToPdf).mockRejectedValue(error);

  await expect(
    onUpload(new File(["slides"], "a.pptx"), { pageId: "page-id" }),
  ).rejects.toBe(error);

  expect(notifications.show).toHaveBeenCalledWith(
    expect.objectContaining({
      message: "PowerPoint conversion is unavailable",
    }),
  );
  expect(uploadFile).not.toHaveBeenCalled();
});

it("accepts only presentations within the size limit", () => {
  expect(validateFn(new File(["a"], "a.pptx"))).toBe(true);
  expect(validateFn(new File(["a"], "a.pdf"))).toBe(false);
  expect(validateFn(new File(["more than ten"], "a.pptx"))).toBe(false);
  expect(notifications.show).toHaveBeenCalledTimes(1);
});
