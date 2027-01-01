import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, expect, it, vi } from "vitest";
import CommandList from "./command-list";
import { getSuggestionItems } from "./menu-items";

vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});
vi.mock("@/i18n.ts", async () => {
  const { createInstance } = await import("i18next");
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: {} });
  return { default: i18n };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeAll(() => {
  window.matchMedia ??= (media) =>
    ({
      media,
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList;
  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => {};
});

it("runs the item that is clicked", () => {
  const command = vi.fn();
  render(
    <MantineProvider>
      <CommandList
        items={getSuggestionItems({ query: "heading 2" })}
        command={command}
        editor={{ isDestroyed: false }}
      />
    </MantineProvider>,
  );
  fireEvent.click(screen.getByRole("option", { name: /Heading 2/ }));
  expect(command).toHaveBeenCalledWith(
    expect.objectContaining({ title: "Heading 2" }),
  );
});
