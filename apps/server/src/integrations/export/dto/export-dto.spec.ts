import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ExportPageDto, ExportSpaceDto } from './export-dto';

const ID = '019a4f3e-0000-7000-8000-000000000001';

describe('export formats', () => {
  it('accepts docx for a page', async () => {
    const dto = plainToInstance(ExportPageDto, { pageId: ID, format: 'docx' });

    expect(await validate(dto)).toEqual([]);
  });

  it('rejects docx for a space', async () => {
    const dto = plainToInstance(ExportSpaceDto, {
      spaceId: ID,
      format: 'docx',
    });
    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(['format']);
  });
});