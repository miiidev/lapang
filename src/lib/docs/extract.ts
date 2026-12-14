/**
 * 100% Client-Side PDF & DOCX text extractor.
 * Uploaded assignment briefs and timetable PDFs never leave the browser as binary files.
 */

export const MAX_DOC_BYTES = 10 * 1024 * 1024;
const MAX_PDF_PAGES = 50;
const MAX_DOCX_XML_CHARS = 5 * 1024 * 1024;

export interface ExtractedDocResult {
  text: string;
  pageCount: number;
  looksScanned: boolean;
}

export async function extractPdfTextClient(
  file: File
): Promise<ExtractedDocResult> {
  if (file.size > MAX_DOC_BYTES) {
    throw new Error("PDF exceeds the 10 MB limit. Trim or compress it first.");
  }

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;

  const pageTexts: string[] = [];
  let totalChars = 0;
  const pagesToRead = Math.min(doc.numPages, MAX_PDF_PAGES);

  for (let p = 1; p <= pagesToRead; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();

    // Group items by approximate Y row so tabular timetables preserve row structure!
    const rows = new Map<number, Array<{ x: number; str: string }>>();
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const tx = Array.isArray(item.transform) ? item.transform[4] : 0;
      const ty = Array.isArray(item.transform)
        ? Math.round(item.transform[5] / 4) * 4
        : 0;
      const list = rows.get(ty) ?? [];
      list.push({ x: tx, str: item.str });
      rows.set(ty, list);
    }

    const sortedYs = [...rows.keys()].sort((a, b) => b - a);
    const lines = sortedYs.map((y) => {
      const cells = (rows.get(y) ?? []).sort((a, b) => a.x - b.x);
      return cells.map((c) => c.str).join("  ");
    });

    const pageStr = lines.join("\n").trim();
    totalChars += pageStr.length;
    if (pageStr) pageTexts.push(pageStr);
  }

  const fullText = normalizeExtractedText(pageTexts.join("\n\n"));
  const looksScanned = doc.numPages > 0 && totalChars < 40;

  return {
    text: fullText,
    pageCount: doc.numPages,
    looksScanned,
  };
}

export async function extractDocxTextClient(
  file: File
): Promise<ExtractedDocResult> {
  if (file.size > MAX_DOC_BYTES) {
    throw new Error("DOCX exceeds the 10 MB limit. Trim or compress it first.");
  }

  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    throw new Error("Invalid .docx file (missing word/document.xml).");
  }

  const xml = await docXmlFile.async("string");
  if (xml.length > MAX_DOCX_XML_CHARS) {
    throw new Error("DOCX document content is too large to process safely.");
  }
  // Preserve table cell boundaries with " | " and paragraph boundaries with "\n"
  const withBreaks = xml
    .replace(/<\/w:tc>/g, " | ")
    .replace(/<\/w:tr>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<w:tab\/>/g, "\t");

  const plain = withBreaks
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

  const normalized = normalizeExtractedText(plain);
  return {
    text: normalized,
    pageCount: 1,
    looksScanned: normalized.length < 20,
  };
}

export function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
