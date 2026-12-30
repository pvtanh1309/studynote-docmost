import { Document, Packer, Paragraph } from 'docx';
import * as JSZip from 'jszip';
import { extractFileText, isSearchableFile } from './attachment-text';

function buildPdf(text: string): Buffer {
  const content = `BT /F1 24 Tf 72 700 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

describe('extractFileText', () => {
  it('reads the text of a PDF', async () => {
    const text = await extractFileText(buildPdf('Load balancer notes'), '.PDF');

    expect(text).toContain('Load balancer notes');
  });

  it('keeps the words of neighbouring Word paragraphs apart', async () => {
    const buffer = await Packer.toBuffer(
      new Document({
        sections: [
          { children: [new Paragraph('Học máy'), new Paragraph('cơ bản')] },
        ],
      }),
    );

    expect(await extractFileText(buffer, '.docx')).toBe('Học máy cơ bản');
  });

  it('removes characters Postgres rejects and composes accents', async () => {
    const decomposed = 'Ho\u0323c\0 may\n\nmo\u0301i';

    expect(await extractFileText(Buffer.from(decomposed), '.txt')).toBe(
      'Họ' + 'c may mói',
    );
  });

  it('refuses a small file whose XML expands too far to parse', async () => {
    const zip = new JSZip();
    zip.file('word/document.xml', '<b/>'.repeat(6 * 1024 * 1024));
    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
    });

    await expect(extractFileText(buffer, '.docx')).rejects.toThrow(
      'Document text is too large',
    );
  });

  it('fails on a file that is not what its extension says', async () => {
    await expect(
      extractFileText(Buffer.from('not a zip'), '.docx'),
    ).rejects.toThrow();
  });
});

describe('isSearchableFile', () => {
  it.each(['.pdf', '.DOCX', '.pptx', '.txt', '.md'])('accepts %s', (ext) => {
    expect(isSearchableFile(ext)).toBe(true);
  });

  it.each(['.png', '.zip', '', 'constructor'])('rejects %p', (ext) => {
    expect(isSearchableFile(ext)).toBe(false);
  });
});
