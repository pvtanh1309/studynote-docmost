import { BadRequestException } from '@nestjs/common';
import { markdownToHtml } from '@docmost/editor-ext';
import { processPdfWithImages } from '@docmost/pdf-inspector';
import { load } from 'cheerio';
import {
  addImage,
  ImportedDocument,
  ImportedImage,
} from './imported-document';

// Private use characters stand in for text that Markdown would read as HTML or math
const LESS_THAN = '\uE000';
const DOLLAR = '\uE001';

export async function pdfToHtml(buffer: Buffer): Promise<ImportedDocument> {
  const pdf = processPdfWithImages(buffer);
  const markdown = pdf.markdown ?? '';

  if (!markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim()) {
    throw new BadRequestException(
      'This PDF has no readable text. Scanned PDFs are not supported.',
    );
  }

  const html = await markdownToHtml(
    markdown.replace(/<(?!br\s*\/?>)/gi, LESS_THAN).replaceAll('$', DOLLAR),
  );
  const $ = load(
    html.replaceAll(LESS_THAN, '&lt;').replaceAll(DOLLAR, '$'),
    null,
    false,
  );

  const images: ImportedImage[] = [];
  $('img').each((_, el) => {
    const index = $(el).attr('src')?.match(/^pdf-image:\/\/(\d+)$/)?.[1];
    const image = index && pdf.images[Number(index)];
    const attributes =
      image &&
      addImage(
        images,
        `image${images.length + 1}.${image.format === 'Png' ? 'png' : 'jpg'}`,
        image.data,
      );
    if (attributes) $(el).removeAttr('alt').attr(attributes);
    else $(el).remove();
  });

  return { html: $.html(), images };
}
