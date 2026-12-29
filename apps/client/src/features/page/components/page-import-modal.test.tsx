import { MantineProvider } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { importPage } from "@/features/page/services/page-service.ts";
import PageImportModal from "./page-import-modal";

vi.mock("@/features/page/services/page-service.ts", () => ({
  importPage: vi.fn(),
  importZip: vi.fn(),
}));
vi.mock("@/main.tsx", () => ({ queryClient: {} }));
vi.mock("@/features/websocket/use-query-emit.ts", () => ({
  useQueryEmit: () => vi.fn(),
}));
vi.mock("@/ee/hooks/use-feature", () => ({ useHasFeature: () => false }));
vi.mock("@/ee/hooks/use-upgrade-label", () => ({
  useUpgradeLabel: () => "Upgrade",
}));
vi.mock("@mantine/notifications", () => ({
  notifications: { show: vi.fn(() => "id"), update: vi.fn() },
}));

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

beforeEach(() => vi.clearAllMocks());

function renderModal() {
  render(
    <MantineProvider env="test">
      <PageImportModal spaceId="space-id" open onClose={() => {}} />
    </MantineProvider>,
  );
}

function selectFile(accept: string, name: string) {
  const file = new File(["content"], name);
  const input = document.querySelector(`input[accept="${accept}"]`);
  fireEvent.change(input, { target: { files: [file] } });
  return file;
}

it.each([
  ["Word (DOCX)", ".docx"],
  ["PDF", ".pdf"],
  ["PowerPoint (PPTX)", ".pptx"],
])("imports %s without a license", async (label, extension) => {
  vi.mocked(importPage).mockResolvedValue({ id: "page-id" } as any);
  renderModal();

  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: label }).disabled,
  ).toBe(false);
  const file = selectFile(extension, `lesson${extension}`);

  await waitFor(() =>
    expect(importPage).toHaveBeenCalledWith(file, "space-id"),
  );
});

it("shows why the server refused a file", async () => {
  vi.mocked(importPage).mockRejectedValue({
    response: { data: { message: "This PDF has no readable text." } },
  });
  renderModal();
  selectFile(".pdf", "scan.pdf");

  await waitFor(() =>
    expect(notifications.update).toHaveBeenCalledWith(
      expect.objectContaining({ message: "This PDF has no readable text." }),
    ),
  );
});
