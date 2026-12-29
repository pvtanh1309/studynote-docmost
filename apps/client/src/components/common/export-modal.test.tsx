import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { exportPage } from "@/features/page/services/page-service.ts";
import { exportSpace } from "@/features/space/services/space-service";
import ExportModal from "./export-modal";

vi.mock("@/features/page/services/page-service.ts", () => ({
  exportPage: vi.fn(),
}));
vi.mock("@/features/space/services/space-service", () => ({
  exportSpace: vi.fn(),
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
  Element.prototype.scrollIntoView = () => {};
});

beforeEach(() => vi.mocked(exportPage).mockClear());

function renderModal(type: "page" | "space") {
  render(
    <MantineProvider env="test">
      <ExportModal id="test-id" type={type} open onClose={() => {}} />
    </MantineProvider>,
  );
  fireEvent.click(screen.getByRole("combobox"));
}

it.each([
  ["Word (.docx)", "docx"],
  ["PDF", "pdf"],
])("exports a page to %s", async (label, format) => {
  renderModal("page");
  fireEvent.click(await screen.findByText(label));
  fireEvent.click(screen.getByRole("button", { name: "Export" }));

  await waitFor(() =>
    expect(exportPage).toHaveBeenCalledWith({
      pageId: "test-id",
      format,
      includeChildren: false,
      includeAttachments: false,
    }),
  );
});

it("exports a space to PDF", async () => {
  renderModal("space");
  fireEvent.click(await screen.findByText("PDF"));
  fireEvent.click(screen.getByRole("button", { name: "Export" }));

  await waitFor(() =>
    expect(exportSpace).toHaveBeenCalledWith({
      spaceId: "test-id",
      format: "pdf",
      includeAttachments: false,
    }),
  );
});