import * as JSZip from 'jszip';
import { PdfConversionController } from './pdf-conversion.controller';

const GOTENBERG_URL = 'http://gotenberg:3000';

function buildPptx(fileName = 'ppt/presentation.xml') {
  return new JSZip()
    .file(fileName, '<p:presentation/>')
    .generateAsync({ type: 'nodebuffer' });
}

async function convert(
  filename: string,
  data: Buffer,
  gotenbergUrl: string | undefined = GOTENBERG_URL,
  truncated = false,
) {
  const controller = new PdfConversionController({
    getGotenbergUrl: () => gotenbergUrl,
    getFileUploadSizeLimit: () => '50mb',
  } as any);
  const res = { header: jest.fn().mockReturnThis(), send: jest.fn() };
  const file = {
    filename,
    file: { truncated },
    toBuffer: async () => data,
  };
  await controller.convertToPdf({ file: async () => file } as any, res as any);
  return res;
}

describe('PdfConversionController', () => {
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    fetchMock = jest
      .spyOn(global, 'fetch')
      .mockImplementation(async () => new Response('%PDF-slides'));
  });
  afterEach(() => fetchMock.mockRestore());

  it('converts a presentation with Gotenberg', async () => {
    const pptx = await buildPptx();
    const res = await convert('Bài giảng.PPTX', pptx);

    expect(res.header).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    expect(res.send.mock.calls[0][0].toString()).toBe('%PDF-slides');
    const [url, { body }] = fetchMock.mock.calls[0];
    expect(url).toBe(`${GOTENBERG_URL}/forms/libreoffice/convert`);
    const sent = body.get('files');
    expect(sent.name).toBe('slides.pptx');
    expect(Buffer.from(await sent.arrayBuffer())).toEqual(pptx);
  });

  it.each([
    ['another file type', 'page.html', () => buildPptx()],
    ['HTML named .pptx', 'a.pptx', async () => Buffer.from('<html></html>')],
    ['an archive without slides', 'a.pptx', () => buildPptx('word/a.xml')],
  ])('never sends %s to Gotenberg', async (_label, name, build) => {
    await expect(convert(name, await build())).rejects.toMatchObject({
      status: 400,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a missing Gotenberg URL', async () => {
    await expect(convert('a.pptx', await buildPptx(), '')).rejects.toThrow(
      'PowerPoint embedding is not configured',
    );
  });

  it('reports that Gotenberg is down', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(convert('a.pptx', await buildPptx())).rejects.toMatchObject({
      status: 503,
      message: 'PowerPoint conversion is unavailable',
    });
  });

  it('rejects a file over the upload limit', async () => {
    await expect(
      convert('a.pptx', await buildPptx(), GOTENBERG_URL, true),
    ).rejects.toMatchObject({ status: 413 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
