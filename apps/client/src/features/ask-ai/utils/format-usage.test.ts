import { describe, expect, it } from "vitest";
import { formatCost } from "./format-usage";

describe("formatCost", () => {
  it.each([
    [0, "$0.00"],
    [0.00001, "<$0.0001"],
    [0.00214, "$0.0021"],
    [1234.5, "$1,234.50"],
  ])("writes %d as %s", (cost, text) => expect(formatCost(cost)).toBe(text));
});
