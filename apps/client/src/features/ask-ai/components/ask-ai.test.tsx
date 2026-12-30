import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { askAi } from "@/features/ask-ai/services/ask-ai-service.ts";
import { AskAi } from "./ask-ai";

const role = vi.hoisted(() => ({ isOwner: true }));
vi.mock("@/hooks/use-user-role.tsx", () => ({ default: () => role }));
vi.mock("@/features/ask-ai/services/ask-ai-service.ts", () => ({
  askAi: vi.fn(),
}));

const askAiMock = vi.mocked(askAi);
const source = {
  id: 1,
  type: "page" as const,
  title: "CAP",
  pageSlugId: "abc",
  pageTitle: "CAP",
  spaceSlug: "general",
};

const open = (path = "/home") => {
  render(
    <Provider store={createStore()}>
      <MantineProvider env="test">
        <MemoryRouter initialEntries={[path]}>
          <AskAi />
        </MemoryRouter>
      </MantineProvider>
    </Provider>,
  );
  fireEvent.click(screen.getAllByRole("button", { name: "Ask AI" })[0]);
};

const ask = (question: string) => {
  const input = screen.getByRole("textbox", { name: "Your question" });
  fireEvent.change(input, { target: { value: question } });
  fireEvent.keyDown(input, { key: "Enter" });
};

describe("AskAi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    role.isOwner = true;
    // jsdom lacks the browser APIs that Mantine reads
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { addEventListener: () => {}, removeEventListener: () => {} },
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("asks about the open page and shows the answer with its source", async () => {
    askAiMock.mockResolvedValue({ answer: "Pick one [1]", sources: [source] });
    open("/s/general/p/cap-abc");
    ask("What is CAP?");

    await screen.findByText(/Pick one/);
    expect(askAiMock).toHaveBeenCalledWith({
      question: "What is CAP?",
      pageId: "abc",
      history: [],
    });
    expect(screen.getByRole("link", { name: /CAP/ })).toBeTruthy();
  });

  it("sends the earlier conversation and keeps it when closed", async () => {
    askAiMock.mockResolvedValue({ answer: "First", sources: [] });
    open();
    ask("One");
    await screen.findByText("First");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Ask AI" })[0]);
    ask("Two");

    await waitFor(() => expect(askAiMock).toHaveBeenCalledTimes(2));
    expect(askAiMock.mock.calls[1][0].history).toEqual([
      { role: "user", content: "One" },
      { role: "assistant", content: "First" },
    ]);
  });

  it("shows the server's reason and asks again on retry", async () => {
    askAiMock.mockRejectedValueOnce({
      response: { data: { message: "The AI service is not running" } },
    });
    askAiMock.mockResolvedValueOnce({ answer: null, sources: [] });
    open();
    ask("One");

    await screen.findByText("The AI service is not running");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("No notes or files match this question.");
    expect(askAiMock.mock.calls[1][0]).toMatchObject({
      question: "One",
      history: [],
    });
  });

  it("drops an answer that arrives after a new chat started", async () => {
    let resolve: (value: any) => void;
    askAiMock.mockReturnValue(new Promise((r) => (resolve = r)));
    open();
    ask("One");
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    resolve({ answer: "Late", sources: [] });

    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Late")).toBeNull();
    expect(screen.queryByText("One")).toBeNull();
  });

  it("keeps an unsent question and returns the focus when closed", () => {
    open();
    const input = screen.getByRole("textbox", { name: "Your question" });
    fireEvent.change(input, { target: { value: "Draft" } });
    fireEvent.keyDown(input, { key: "Escape" });
    const button = screen.getAllByRole("button", { name: "Ask AI" })[0];

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(screen.getByDisplayValue("Draft")).toBeTruthy();
  });

  it("is hidden from everyone but the owner", () => {
    role.isOwner = false;
    render(
      <MantineProvider env="test">
        <MemoryRouter>
          <AskAi />
        </MemoryRouter>
      </MantineProvider>,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});
