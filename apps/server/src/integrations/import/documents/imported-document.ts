import * as path from 'path';
import { v7 as uuid7 } from 'uuid';
import * as yauzl from 'yauzl';
import { getMimeType, sanitizeFileName } from '../../../common/helpers';

const MAX_EXTRACTED_BYTES = 256 * 1024 * 1024;
const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'];

export type ImportedImage = {
  id: string;
  fileName: string;
  fileExt: string;
  mimeType: string;
  data: Buffer;
};

export type ImportedDocument = { html: string; images: ImportedImage[] };

/**
 * Registers an image and returns the attributes of its <img> element.
 * Returns undefined for formats browsers cannot show, such as EMF.
 */
export function addImage(
  images: ImportedImage[],
  name: string,
  data: Buffer,
): { src: string; [attribute: string]: string } | undefined {
  const fileExt = path.extname(name).toLowerCase();
  if (!IMAGE_EXTENSIONS.includes(fileExt)) return undefined;

  const id = uuid7();
  const fileName = sanitizeFileName(path.basename(name));
  images.push({ id, fileName, fileExt, mimeType: getMimeType(fileName), data });
  return {
    src: `/api/files/${id}/${encodeURIComponent(fileName)}`,
    'data-attachment-id': id,
    'data-size': String(data.length),
  };
}

/** Unzips an Office file in memory, refusing archives that expand too far. */
export async function readOfficeArchive(
  buffer: Buffer,
): Promise<Map<string, Buffer>> {
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) =>
    yauzl.fromBuffer(
      buffer,
      { lazyEntries: true, validateEntrySizes: true },
      (err, file) => (err ? reject(err) : resolve(file)),
    ),
  );

  const files = new Map<string, Buffer>();
  let extractedBytes = 0;

  return new Promise((resolve, reject) => {
    zip.on('error', reject);
    zip.on('end', () => resolve(files));
    zip.on('entry', (entry: yauzl.Entry) => {
      extractedBytes += entry.uncompressedSize;
      if (extractedBytes > MAX_EXTRACTED_BYTES) {
        reject(new Error('Document exceeds the allowed extracted size limit'));
        return;
      }
      zip.openReadStream(entry, (err, stream) => {
        if (err) return reject(err);
        const chunks: Buffer[] = [];
        stream.on('error', reject);
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('end', () => {
          files.set(entry.fileName, Buffer.concat(chunks));
          zip.readEntry();
        });
      });
    });
    zip.readEntry();
  });
}
