import { describe, expect, it } from "vitest";
import type { AskAiSource } from "@/features/ask-ai/services/ask-ai-service.ts";
import { renderAnswer } from "./render-answer";

const source = (id: number): AskAiSource => ({
  id,
  type: "page",
  title: `Note ${id}`,
  pageSlugId: `slug${id}`,
  pageTitle: `Note ${id}`,
  spaceSlug: "general",
});

const render = (answer: string, sources = [source(1), source(2)]) => {
  const div = document.createElement("div");
  div.innerHTML = renderAnswer(answer, sources);
  return div;
};

describe("renderAnswer", () => {
  it("links citations to their pages", () => {
    const links = render("**CAP** [1], Redis [1, 2].").querySelectorAll("a");

    expect([...links].map((link) => link.textContent)).toEqual([
      "[1]",
      "[1]",
      "[2]",
    ]);
    expect(links[2].getAttribute("href")).toBe("/s/general/p/note-2-slug2");
  });

  it("leaves unknown sources and code alone", () => {
    const answer = render("Unknown [9] and `list[1]`");
    expect(answer.querySelector("a")).toBeNull();
    expect(answer.textContent).toContain("[9] and list[1]");
  });

  it("removes links, images and scripts written by the model", () => {
    const answer = render(
      "![x](https://evil.example/?q=secret) [click](https://evil.example) <img src=x onerror=alert(1)><script>alert(1)</script> [1]",
    );
    expect(answer.querySelector("img, script")).toBeNull();
    expect(answer.querySelectorAll("a")).toHaveLength(1);
    expect(answer.innerHTML).not.toContain("evil.example");
  });
});
