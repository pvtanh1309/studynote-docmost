import { load } from 'cheerio';
import * as mammoth from 'mammoth';
import {
  addImage,
  ImportedDocument,
  ImportedImage,
  readOfficeArchive,
} from './imported-document';

const STYLE_MAP = ["p[style-name='Title'] => h1:fresh", 'u => u'];

export async function docxToHtml(buffer: Buffer): Promise<ImportedDocument> {
  // mammoth unzips without a size limit, so check the archive first
  await readOfficeArchive(buffer);

  const images: ImportedImage[] = [];
  const { value } = await mammoth.convertToHtml(
    { buffer },
    {
      styleMap: STYLE_MAP,
      convertImage: mammoth.images.imgElement(async (image) => {
        const extension = image.contentType?.split('/')[1] ?? '';
        const name = `image${images.length + 1}.${extension}`;
        return (
          addImage(images, name, await image.readAsBuffer()) ?? { src: '' }
        );
      }),
    },
  );

  const $ = load(value, null, false);
  $('img[src=""]').remove();

  // mammoth reads <w:tblHeader w:val="false"/> as true and marks every row as a header
  $('table').each((_, table) => {
    const rows = $(table).children('thead').children('tr');
    if ($(table).children('tbody').length || rows.length < 2) return;
    rows
      .slice(1)
      .children('th')
      .each((_, cell) => {
        cell.tagName = 'td';
      });
  });

  return { html: $.html(), images };
}
