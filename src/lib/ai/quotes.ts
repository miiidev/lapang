import { RubricItem } from "@/lib/schedule/types";

function normalizeForQuoteMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u2018\u2019\u201C\u201D"'`]/g, "")
    .replace(/[\u2013\u2014-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Verifies every extracted rubric `source_quote` against the pasted brief text.
 * Marks `quote_unverified: true` if the LLM paraphrased or hallucinated the quote.
 */
export function verifyRubricQuotes(
  rubric: RubricItem[],
  briefText: string
): RubricItem[] {
  const normalizedBrief = normalizeForQuoteMatch(briefText);

  return rubric.map((item) => {
    const q = normalizeForQuoteMatch(item.source_quote);
    if (!q || q.length < 8) {
      return { ...item, quote_unverified: true };
    }
    const found = normalizedBrief.includes(q);
    return found
      ? { ...item, quote_unverified: false }
      : { ...item, quote_unverified: true };
  });
}
