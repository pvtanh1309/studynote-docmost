import { execFile } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { extractText } from '@docmost/pdf-inspector';
import { pdfToText } from './pdf-text';

jest.mock('node:child_process', () => ({ execFile: jest.fn() }));
jest.mock('@docmost/pdf-inspector', () => ({ extractText: jest.fn() }));

function mockPdftotext(error: Error | null, stdout = '') {
  const stdin = new PassThrough();
  jest.mocked(execFile).mockImplementation(((...args: any[]) => {
    stdin.on('finish', () => args[3](error, stdout));
    return { stdin };
  }) as any);
  return stdin;
}

describe('pdfToText', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(extractText).mockReturnValue('D  li u quan h ữ ệ ệ');
  });

  it('sends the file to pdftotext and returns its text', async () => {
    const stdin = mockPdftotext(null, 'Dữ liệu quan hệ');

    expect(await pdfToText(Buffer.from('%PDF'))).toBe('Dữ liệu quan hệ');
    expect(stdin.read().toString()).toBe('%PDF');
    expect(extractText).not.toHaveBeenCalled();
  });

  it.each([
    ['is not installed', Object.assign(new Error('spawn'), { code: 'ENOENT' })],
    ['cannot read the file', new Error('Command failed')],
  ])('uses pdf-inspector when pdftotext %s', async (_, error) => {
    mockPdftotext(error);

    expect(await pdfToText(Buffer.from('%PDF'))).toBe('D  li u quan h ữ ệ ệ');
  });

  it('survives pdftotext closing its input early', async () => {
    const stdin = mockPdftotext(new Error('Command failed'));
    const result = pdfToText(Buffer.from('%PDF'));
    stdin.emit('error', new Error('EPIPE'));

    expect(await result).toBe('D  li u quan h ữ ệ ệ');
  });

  it('keeps the environment of the server from pdftotext', async () => {
    mockPdftotext(null, 'text');
    await pdfToText(Buffer.from('%PDF'));

    const options = jest.mocked(execFile).mock.calls[0][2] as any;
    expect(Object.keys(options.env)).toEqual(['PATH']);
  });
});
