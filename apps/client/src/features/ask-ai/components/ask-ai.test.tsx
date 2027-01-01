import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  askAi,
  type AskAiSettings,
  getAskAiSettings,
  updateAskAiSettings,
} from "@/features/ask-ai/services/ask-ai-service.ts";
import { AskAi } from "./ask-ai";

const role = vi.hoisted(() => ({ isOwner: true }));
vi.mock("@/hooks/use-user-role.tsx", () => ({ default: () => role }));
vi.mock("@/features/ask-ai/services/ask-ai-service.ts", () => ({
  askAi: vi.fn(),
  getAskAiSettings: vi.fn(),
  updateAskAiSettings: vi.fn(),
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

const settings: AskAiSettings = {
  provider: "claude-cli",
  model: null,
  hasApiKey: false,
  providers: [
    {
      id: "claude-cli",
      available: true,
      defaultModel: "sonnet",
      models: [
        { id: "sonnet", name: "Claude Sonnet" },
        { id: "opus", name: "Claude Opus" },
      ],
    },
    { id: "codex-cli", available: false, defaultModel: null, models: [] },
    {
      id: "anthropic-api",
      available: true,
      defaultModel: "claude-sonnet-5-6",
      models: [{ id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6" }],
    },
  ],
};

const open = (path = "/home") => {
  render(
    <Provider store={createStore()}>
      <QueryClientProvider client={new QueryClient()}>
        <MantineProvider env="test">
          <MemoryRouter initialEntries={[path]}>
            <AskAi />
          </MemoryRouter>
        </MantineProvider>
      </QueryClientProvider>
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
    vi.mocked(getAskAiSettings).mockResolvedValue(settings);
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
      <QueryClientProvider client={new QueryClient()}>
        <MantineProvider env="test">
          <MemoryRouter>
            <AskAi />
          </MemoryRouter>
        </MantineProvider>
      </QueryClientProvider>,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(getAskAiSettings).not.toHaveBeenCalled();
  });

  const openSettings = async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Claude Code/ }));
    return screen.findByRole("dialog", { name: "AI model" });
  };

  it("saves an API key and shows the model it uses now", async () => {
    vi.mocked(updateAskAiSettings).mockResolvedValue({
      ...settings,
      provider: "anthropic-api",
      hasApiKey: true,
    });
    await openSettings();
    fireEvent.click(screen.getByRole("radio", { name: "API key" }));
    fireEvent.change(screen.getByLabelText(/Claude API key/), {
      target: { value: " test-key " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByRole("button", { name: "Claude API · Claude Sonnet 5.6" });
    expect(vi.mocked(updateAskAiSettings).mock.calls[0][0]).toEqual({
      provider: "anthropic-api",
      model: null,
      apiKey: "test-key",
    });
  });

  it("shows why a key was refused and keeps the form open", async () => {
    vi.mocked(updateAskAiSettings).mockRejectedValue({
      response: { data: { message: "The Claude API key is not valid." } },
    });
    await openSettings();
    fireEvent.click(screen.getByRole("radio", { name: "API key" }));
    fireEvent.change(screen.getByLabelText(/Claude API key/), {
      target: { value: "wrong" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("The Claude API key is not valid.");
    expect(screen.getByRole("dialog", { name: "AI model" })).toBeTruthy();
  });

  it("keeps the chat open when Escape closes the settings", async () => {
    const dialog = await openSettings();
    fireEvent.keyDown(dialog, { key: "Escape" });

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "AI model" })).toBeNull(),
    );
    expect(screen.getByRole("dialog", { name: "Ask AI" })).toBeTruthy();
  });
});
