import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ExportPageDto, ExportSpaceDto } from './export-dto';

const ID = '019a4f3e-0000-7000-8000-000000000001';

describe('export formats', () => {
  it.each(['docx', 'pdf'])('accepts %s for a page and a space', async (format) => {
    const page = plainToInstance(ExportPageDto, { pageId: ID, format });
    const space = plainToInstance(ExportSpaceDto, { spaceId: ID, format });

    expect(await validate(page)).toEqual([]);
    expect(await validate(space)).toEqual([]);
  });

  it('rejects an unknown format', async () => {
    const dto = plainToInstance(ExportSpaceDto, { spaceId: ID, format: 'exe' });
    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(['format']);
  });
});