import {
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from 'docx';
import * as JSZip from 'jszip';
import { ImportService } from './import.service';

// ESM only, which Jest does not transform here
jest.mock('@sindresorhus/slugify', () => ({ default: (text: string) => text }));

const USER_ID = '019a5000-0000-7000-8000-000000000001';
const WORKSPACE_ID = '019a5000-0000-7000-8000-000000000002';
const SPACE_ID = '019a5000-0000-7000-8000-000000000003';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function buildService() {
  const attachments: any[] = [];
  const storage = { upload: jest.fn(async () => undefined) };
  const pageRepo = { insertPage: jest.fn(async (page: any) => page) };
  const query: any = { executeTakeFirst: async () => undefined };
  for (const method of ['select', 'where', 'orderBy', 'limit']) {
    query[method] = () => query;
  }
  const db = {
    selectFrom: () => query,
    insertInto: () => ({
      values: (row: any) => ({
        execute: async () => void attachments.push(row),
      }),
    }),
  };
  const service = new ImportService(
    pageRepo as any,
    storage as any,
    db as any,
    {} as any,
    {} as any,
    { findById: async () => undefined } as any,
    { findById: async () => undefined } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );
  const importFile = (filename: string, data: Buffer): Promise<any> =>
    service.importPage(
      Promise.resolve({
        filename,
        file: { truncated: false },
        toBuffer: async () => data,
      } as any),
      USER_ID,
      SPACE_ID,
      WORKSPACE_ID,
    );
  return { importFile, attachments, storage, pageRepo };
}

function findNodes(json: any, type: string): any[] {
  return [
    ...(json?.type === type ? [json] : []),
    ...(json?.content ?? []).flatMap((child: any) => findNodes(child, type)),
  ];
}

function textOf(json: any): string {
  return json.text ?? (json.content ?? []).map(textOf).join('');
}

function expectStoredImage(page: any, built: ReturnType<typeof buildService>) {
  const [image] = findNodes(page.content, 'image');
  const [attachment] = built.attachments;
  expect(built.attachments).toHaveLength(1);
  expect(attachment).toMatchObject({
    id: image.attrs.attachmentId,
    pageId: page.id,
    spaceId: SPACE_ID,
    workspaceId: WORKSPACE_ID,
    creatorId: USER_ID,
    mimeType: 'image/png',
    fileExt: '.png',
  });
  expect(image.attrs.src).toBe(
    `/api/files/${attachment.id}/${attachment.fileName}`,
  );
  expect(built.storage.upload).toHaveBeenCalledWith(
    `${WORKSPACE_ID}/files/${attachment.id}/${attachment.fileName}`,
    expect.any(Buffer),
  );
}

describe('Word import', () => {
  const row = (...cells: string[]) =>
    new TableRow({
      tableHeader: false,
      children: cells.map(
        (text) => new TableCell({ children: [new Paragraph(text)] }),
      ),
    });

  it('keeps headings, formatting, tables and images', async () => {
    const built = buildService();
    const docx = await Packer.toBuffer(
      new Document({
        sections: [
          {
            children: [
              new Paragraph({ text: 'Bài 1', heading: HeadingLevel.TITLE }),
              new Paragraph({ text: 'Mục', heading: HeadingLevel.HEADING_2 }),
              new Paragraph({
                children: [
                  new TextRun({ text: 'Tiếng Việt', bold: true }),
                  new TextRun({ text: 'gạch chân', underline: {} }),
                ],
              }),
              new Table({ rows: [row('Môn', 'Số buổi'), row('Docker', '3')] }),
              new Paragraph({
                children: [
                  new ImageRun({
                    type: 'png',
                    data: PNG,
                    transformation: { width: 10, height: 10 },
                  }),
                ],
              }),
            ],
          },
        ],
      }),
    );

    const page = await built.importFile('lesson.docx', docx);

    expect(page.title).toBe('Bài 1');
    expect(findNodes(page.content, 'heading').map(textOf)).toEqual(['Mục']);
    expect(
      findNodes(page.content, 'text')
        .filter((node) => node.marks)
        .map((node) => [node.text, node.marks[0].type]),
    ).toEqual([
      ['Tiếng Việt', 'bold'],
      ['gạch chân', 'underline'],
    ]);
    expect(findNodes(page.content, 'tableHeader').map(textOf)).toEqual([
      'Môn',
      'Số buổi',
    ]);
    expect(findNodes(page.content, 'tableCell').map(textOf)).toEqual([
      'Docker',
      '3',
    ]);
    expectStoredImage(page, built);
  });

  it('rejects a file that is not a Word document', async () => {
    const { importFile, pageRepo } = buildService();
    await expect(
      importFile('fake.docx', Buffer.from('not a zip')),
    ).rejects.toThrow('Error processing file content');
    expect(pageRepo.insertPage).not.toHaveBeenCalled();
  });
});

describe('PowerPoint import', () => {
  const REL =
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const NS = `xmlns:a="a" xmlns:p="p" xmlns:r="${REL}"`;
  const run = (text: string, props = '') =>
    `<a:r><a:rPr>${props}</a:rPr><a:t>${text}</a:t></a:r>`;
  const para = (content: string, props = '') =>
    `<a:p>${props}${content}</a:p>`;
  const shape = (ph: string, paragraphs: string) =>
    `<p:sp><p:nvSpPr><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:txBody>${paragraphs}</p:txBody></p:sp>`;
  const title = (text: string) =>
    shape('<p:ph type="title"/>', para(run(text)));
  const slide = (shapes: string) =>
    `<p:sld ${NS}><p:cSld><p:spTree>${shapes}</p:spTree></p:cSld></p:sld>`;
  const rels = (...items: string[]) =>
    `<Relationships>${items.join('')}</Relationships>`;
  const rel = (id: string, target: string, mode = '') =>
    `<Relationship Id="${id}" Target="${target}" ${mode}/>`;

  function buildPptx(files: Record<string, string | Buffer>) {
    const zip = new JSZip();
    for (const [name, data] of Object.entries(files)) zip.file(name, data);
    return zip.generateAsync({ type: 'nodebuffer' });
  }

  it('turns slides into one page in presentation order', async () => {
    const built = buildService();
    const pptx = await buildPptx({
      'ppt/presentation.xml': `<p:presentation ${NS}><p:sldIdLst><p:sldId r:id="rId2"/><p:sldId r:id="rId1"/></p:sldIdLst></p:presentation>`,
      'ppt/_rels/presentation.xml.rels': rels(
        rel('rId1', 'slides/slide1.xml'),
        rel('rId2', '/ppt/slides/slide2.xml'),
      ),
      'ppt/slides/slide1.xml': slide(
        title('Bảng') +
          '<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tblPr firstRow="1"/>' +
          `<a:tr><a:tc gridSpan="2"><a:txBody>${para(run('Môn'))}</a:txBody></a:tc><a:tc hMerge="1"><a:txBody/></a:tc></a:tr>` +
          `<a:tr><a:tc><a:txBody>${para(run('Docker'))}</a:txBody></a:tc><a:tc><a:txBody>${para(run('3'))}</a:txBody></a:tc></a:tr>` +
          '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>' +
          '<p:grpSp><p:pic><p:blipFill><a:blip r:embed="rId5"/></p:blipFill></p:pic></p:grpSp>' +
          shape('', para(run('a &lt;b&gt; c'))) +
          shape('<p:ph type="sldNum"/>', para(run('99'))),
      ),
      'ppt/slides/_rels/slide1.xml.rels': rels(rel('rId5', '../media/a.png')),
      'ppt/media/a.png': PNG,
      'ppt/slides/slide2.xml': slide(
        shape(
          '<p:ph idx="1"/>',
          para(run('Container')) +
            para(run('Khác máy ảo'), '<a:pPr lvl="1"/>') +
            para(run('Trang chủ', '<a:hlinkClick r:id="rId7"/>')) +
            para(run('Xấu', '<a:hlinkClick r:id="rId8"/>')),
        ) + title('Giới thiệu'),
      ),
      'ppt/slides/_rels/slide2.xml.rels': rels(
        rel('rId7', 'https://docs.docker.com/', 'TargetMode="External"'),
        rel('rId8', 'javascript:alert(1)', 'TargetMode="External"'),
      ),
    });

    const page = await built.importFile('deck.pptx', pptx);

    expect(page.title).toBe('Giới thiệu');
    expect(findNodes(page.content, 'heading').map(textOf)).toEqual(['Bảng']);
    const [list, nested] = findNodes(page.content, 'bulletList');
    expect(list.content.map((item: any) => textOf(item.content[0]))).toEqual([
      'Container',
      'Trang chủ',
      'Xấu',
    ]);
    expect(textOf(nested)).toBe('Khác máy ảo');
    const links = findNodes(page.content, 'text').flatMap((node) =>
      (node.marks ?? []).filter((mark: any) => mark.type === 'link'),
    );
    expect(links.map((mark) => mark.attrs.href)).toEqual([
      'https://docs.docker.com/',
    ]);
    const headers = findNodes(page.content, 'tableHeader');
    expect(headers.map((cell) => [textOf(cell), cell.attrs.colspan])).toEqual([
      ['Môn', 2],
    ]);
    expect(findNodes(page.content, 'tableCell').map(textOf)).toEqual([
      'Docker',
      '3',
    ]);
    expect(page.textContent).toContain('a <b> c');
    expect(page.textContent).not.toContain('99');
    expectStoredImage(page, built);
  });

  it('rejects an archive without slides', async () => {
    const { importFile, pageRepo } = buildService();
    await expect(
      importFile('empty.pptx', await buildPptx({ 'a.txt': 'a' })),
    ).rejects.toThrow('Error processing file content');
    expect(pageRepo.insertPage).not.toHaveBeenCalled();
  });
});

describe('PDF import', () => {
  function buildPdf(content: string) {
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = objects.map((body, i) => {
      const offset = pdf.length;
      pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
      return String(offset).padStart(10, '0');
    });
    const xref = pdf.length;
    pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${o} 00000 n \n`).join('')}`;
    pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Buffer.from(pdf, 'latin1');
  }

  it('keeps text that looks like HTML or a formula', async () => {
    const { importFile } = buildService();
    const page = await importFile(
      'notes.pdf',
      buildPdf(
        'BT /F1 12 Tf 72 700 Td (Run docker rm <name> now for $5 or $6 total) Tj ET',
      ),
    );

    expect(page.title).toBe('notes');
    expect(page.textContent).toContain(
      'Run docker rm <name> now for $5 or $6 total',
    );
  });

  it('explains why a PDF without text cannot be imported', async () => {
    const { importFile, pageRepo } = buildService();
    await expect(importFile('scan.pdf', buildPdf(''))).rejects.toThrow(
      'This PDF has no readable text',
    );
    expect(pageRepo.insertPage).not.toHaveBeenCalled();
  });
});
