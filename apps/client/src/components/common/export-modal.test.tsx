import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, expect, it, vi } from "vitest";
import { exportPage } from "@/features/page/services/page-service.ts";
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

function renderModal(type: "page" | "space") {
  render(
    <MantineProvider env="test">
      <ExportModal id="page-id" type={type} open onClose={() => {}} />
    </MantineProvider>,
  );
  fireEvent.click(screen.getByRole("combobox"));
}

it("exports a page to Word", async () => {
  renderModal("page");
  fireEvent.click(await screen.findByText("Word (.docx)"));
  fireEvent.click(screen.getByRole("button", { name: "Export" }));

  await waitFor(() =>
    expect(exportPage).toHaveBeenCalledWith({
      pageId: "page-id",
      format: "docx",
      includeChildren: false,
      includeAttachments: false,
    }),
  );
});

it("does not offer Word for a space", async () => {
  renderModal("space");

  expect(await screen.findByText("HTML")).toBeTruthy();
  expect(screen.queryByText("Word (.docx)")).toBeNull();
});