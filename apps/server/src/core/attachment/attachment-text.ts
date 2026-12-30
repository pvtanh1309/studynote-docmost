import { extractText } from '@docmost/pdf-inspector';
import { load } from 'cheerio';
import { docxToHtml } from '../../integrations/import/documents/docx';
import { readOfficeArchive } from '../../integrations/import/documents/imported-document';
import { pptxToHtml } from '../../integrations/import/documents/pptx';

// Parsed XML takes about 50 times its size in memory, and running out stops the server
const MAX_XML_BYTES = 20 * 1024 * 1024;

const EXTRACTORS: Record<string, (buffer: Buffer) => Promise<string>> = {
  '.pdf': async (buffer) => extractText(buffer),
  '.docx': async (buffer) => {
    await checkXmlSize(buffer);
    return htmlToText((await docxToHtml(buffer)).html);
  },
  '.pptx': async (buffer) => {
    await checkXmlSize(buffer);
    return htmlToText((await pptxToHtml(buffer)).html);
  },
  '.txt': async (buffer) => buffer.toString('utf8'),
  '.md': async (buffer) => buffer.toString('utf8'),
};

export function isSearchableFile(fileExt: string): boolean {
  return Object.keys(EXTRACTORS).includes(fileExt.toLowerCase());
}

export async function extractFileText(
  buffer: Buffer,
  fileExt: string,
): Promise<string> {
  const text = await EXTRACTORS[fileExt.toLowerCase()](buffer);
  return (
    text
      // Postgres text cannot hold null characters
      .replaceAll('\0', '')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

async function checkXmlSize(buffer: Buffer): Promise<void> {
  let bytes = 0;
  for (const [name, data] of await readOfficeArchive(buffer)) {
    if (/\.(xml|rels)$/i.test(name)) bytes += data.length;
  }
  if (bytes > MAX_XML_BYTES) throw new Error('Document text is too large');
}

function htmlToText(html: string): string {
  const $ = load(html, null, false);
  // keeps the last word of a block apart from the first word of the next one
  $('p, h1, h2, h3, h4, h5, h6, li, td, th, br').after(' ');
  return $.root().text();
}
