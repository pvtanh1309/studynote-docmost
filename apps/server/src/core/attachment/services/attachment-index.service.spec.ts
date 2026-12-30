import { AttachmentIndexService } from './attachment-index.service';

function buildService(
  attachment: object | undefined,
  opts: { file?: string; saveErrors?: object[] } = {},
) {
  const saved: any[] = [];
  const saveErrors = [...(opts.saveErrors ?? [])];
  const query: any = {
    set: jest.fn((values) => {
      saved.push(values);
      return query;
    }),
    where: jest.fn(() => query),
    execute: jest.fn(async () => {
      const error = saveErrors.shift();
      if (error) throw error;
    }),
  };
  const storageService = {
    read: jest.fn().mockResolvedValue(Buffer.from(opts.file ?? 'cloud notes')),
  };
  const service = new AttachmentIndexService(
    { findById: jest.fn().mockResolvedValue(attachment) } as any,
    storageService as any,
    { updateTable: jest.fn(() => query) } as any,
  );
  return { service, storageService, saved };
}

const textFile = { id: 'a1', fileExt: '.txt', filePath: 'files/a1.txt' };

describe('AttachmentIndexService', () => {
  it('stores the text of a file', async () => {
    const { service, saved } = buildService(textFile);

    await service.indexAttachment('a1');

    expect(saved).toEqual([
      expect.objectContaining({
        textContent: 'cloud notes',
        indexedAt: expect.any(Date),
      }),
    ]);
  });

  it.each([
    ['missing', undefined],
    ['deleted', { ...textFile, deletedAt: new Date() }],
    ['an image', { ...textFile, fileExt: '.png' }],
  ])('does not read a file that is %s', async (_, attachment) => {
    const { service, storageService, saved } = buildService(attachment);

    await service.indexAttachment('a1');

    expect(storageService.read).not.toHaveBeenCalled();
    expect(saved).toEqual([]);
  });

  it('marks a damaged file as indexed without text', async () => {
    const { service, saved } = buildService({ ...textFile, fileExt: '.docx' });

    await service.indexAttachment('a1');

    expect(saved).toEqual([expect.objectContaining({ textContent: '' })]);
  });

  it('lets the queue retry when the file cannot be loaded', async () => {
    const { service, storageService } = buildService(textFile);
    storageService.read.mockRejectedValue(new Error('storage is down'));

    await expect(service.indexAttachment('a1')).rejects.toThrow(
      'storage is down',
    );
  });

  it('indexes less text when Postgres says the index entry is too large', async () => {
    const { service, saved } = buildService(textFile, {
      file: 'x'.repeat(500_000),
      saveErrors: [{ code: '54000' }, { code: '54000' }],
    });

    await service.indexAttachment('a1');

    expect(saved.map((values) => values.textContent.length)).toEqual([
      500_000, 400_000, 100_000,
    ]);
  });
});
