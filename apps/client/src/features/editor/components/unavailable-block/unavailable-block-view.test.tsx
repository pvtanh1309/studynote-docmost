import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { Editor } from "@tiptap/core";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { mainExtensions } from "@/features/editor/extensions/extensions";

vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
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
});
afterEach(cleanup);

it.each([
  { type: "base", attrs: { pageId: "base-1" } },
  { type: "htmlBlock", attrs: { htmlBlockId: "0195f9d2-7d3e-7b1a-9c3f-1a2b3c4d5e6f" } },
])("shows a notice for a $type block and keeps it in the page", async (block) => {
  let editor: Editor;
  function Page() {
    editor = useEditor({
      extensions: mainExtensions,
      content: { type: "doc", content: [block] },
    });
    return <EditorContent editor={editor} />;
  }
  render(
    <MantineProvider>
      <Page />
    </MantineProvider>,
  );

  await screen.findByText("This block is not available in this edition.");
  expect(editor.getJSON().content[0]).toMatchObject(block);
});
