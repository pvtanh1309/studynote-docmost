import { markdownToHtml } from "@docmost/editor-ext";
import DOMPurify from "dompurify";
import { buildPageUrl } from "@/features/page/page.utils.ts";
import type { AskAiSource } from "@/features/ask-ai/services/ask-ai-service.ts";

// No links or images: text hidden in a note could use them to send data out
const ALLOWED_TAGS = [
  "p", "br", "hr", "strong", "em", "del", "code", "pre", "blockquote",
  "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6",
  "table", "thead", "tbody", "tr", "th", "td",
];
const CITATION = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

export function getSourceUrl(source: AskAiSource): string {
  return buildPageUrl(source.spaceSlug, source.pageSlugId, source.pageTitle);
}

/** Turns the Markdown of an answer into safe HTML, with [1] linking to its source. */
export function renderAnswer(answer: string, sources: AskAiSource[]): string {
  const body = DOMPurify.sanitize(markdownToHtml(answer) as string, {
    ALLOWED_TAGS,
    // lets a list go on counting after a code block
    ALLOWED_ATTR: ["start"],
    RETURN_DOM: true,
  });
  const sourcesById = new Map(sources.map((source) => [source.id, source]));

  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    // list[1] in code is not a citation
    if (!node.parentElement?.closest("code, pre")) textNodes.push(node);
  }

  for (const node of textNodes) {
    const parts: (string | Node)[] = [];
    let end = 0;
    for (const match of node.data.matchAll(CITATION)) {
      const cited = match[1]
        .split(",")
        .map((id) => sourcesById.get(Number(id)));
      if (cited.some((source) => !source)) continue;

      parts.push(node.data.slice(end, match.index));
      for (const source of cited) {
        const link = document.createElement("a");
        link.href = getSourceUrl(source);
        link.title = source.title;
        link.textContent = `[${source.id}]`;
        parts.push(link);
      }
      end = match.index + match[0].length;
    }
    if (end > 0) node.replaceWith(...parts, node.data.slice(end));
  }
  return body.innerHTML;
}
