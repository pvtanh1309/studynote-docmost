import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  searchAttachments,
  searchPage,
} from "@/features/search/services/search-service";
import { useUnifiedSearch } from "./use-unified-search";

vi.mock("@/features/search/services/search-service", () => ({
  searchPage: vi.fn().mockResolvedValue([]),
  searchAttachments: vi.fn().mockResolvedValue([]),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
  </QueryClientProvider>
);

describe("useUnifiedSearch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("searches attachments without a license", async () => {
    renderHook(
      () => useUnifiedSearch({ query: "cloud", contentType: "attachment" }),
      { wrapper },
    );

    await waitFor(() =>
      expect(searchAttachments).toHaveBeenCalledWith({ query: "cloud" }),
    );
    expect(searchPage).not.toHaveBeenCalled();
  });

  it("searches pages by default", async () => {
    renderHook(() => useUnifiedSearch({ query: "cloud" }), { wrapper });

    await waitFor(() =>
      expect(searchPage).toHaveBeenCalledWith({ query: "cloud" }),
    );
    expect(searchAttachments).not.toHaveBeenCalled();
  });
});
