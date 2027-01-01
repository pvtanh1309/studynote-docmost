import { execFile } from 'node:child_process';
import { Logger } from '@nestjs/common';
import { extractText } from '@docmost/pdf-inspector';

const TIMEOUT_MS = 60_000;
const MAX_OUTPUT_BYTES = 50 * 1024 * 1024;

const logger = new Logger('PdfText');

export async function pdfToText(buffer: Buffer): Promise<string> {
  try {
    return await runPdftotext(buffer);
  } catch (err: any) {
    const reason =
      err?.code === 'ENOENT' ? 'pdftotext is not installed' : err?.message;
    logger.warn(`Reading a PDF with pdf-inspector instead: ${reason}`);
    return extractText(buffer);
  }
}

// pdf-inspector moves accented letters to the end of the line when a PDF draws
// them apart from the rest of the word, as Vietnamese slides often do
function runPdftotext(buffer: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'pdftotext',
      ['-q', '-enc', 'UTF-8', '-', '-'],
      {
        encoding: 'utf8',
        timeout: TIMEOUT_MS,
        maxBuffer: MAX_OUTPUT_BYTES,
        // Uploaded files are untrusted, so the parser does not get the server's secrets
        env: { PATH: process.env.PATH },
      },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
    // The process can stop before it reads the whole file; the callback reports why
    child.stdin?.on('error', () => undefined);
    child.stdin?.end(buffer);
  });
}
