import { EncryptionService } from '../../integrations/encryption/encryption.service';
import { AskAiSettingsService } from './ask-ai-settings.service';

const encryption = (secret = 'a'.repeat(32)) =>
  new EncryptionService({ getAppSecret: () => secret } as any);

/** Keeps the rows of both tables; enough of Kysely for this service. */
function fakeDb() {
  const tables: Record<string, any[]> = { askAiSettings: [], askAiKeys: [] };
  const filtered = (table: string) => {
    const filters: [string, unknown][] = [];
    const matches = (row: any) => filters.every(([c, v]) => row[c] === v);
    const query: any = {
      select: () => query,
      where: (column: string, _op: string, value: unknown) => {
        filters.push([column, value]);
        return query;
      },
      matches,
      execute: async () => tables[table].filter(matches),
      executeTakeFirst: async () => tables[table].find(matches),
    };
    return query;
  };
  const db: any = {
    selectFrom: filtered,
    deleteFrom: (table: string) => {
      const query = filtered(table);
      query.execute = async () => {
        tables[table] = tables[table].filter((row) => !query.matches(row));
      };
      return query;
    },
    insertInto: (table: string) => ({
      values: (values: any) => ({
        onConflict: () => ({
          execute: async () => {
            const isSame = (row: any) =>
              row.workspaceId === values.workspaceId &&
              (table === 'askAiSettings' || row.provider === values.provider);
            tables[table] = [
              ...tables[table].filter((row) => !isSame(row)),
              values,
            ];
          },
        }),
      }),
    }),
    transaction: () => ({ execute: (run: any) => run(db) }),
  };
  return { db, tables };
}

function build() {
  const { db, tables } = fakeDb();
  const studyAi = {
    getProviders: jest.fn().mockResolvedValue([]),
    check: jest.fn().mockResolvedValue(undefined),
  };
  const create = (secret?: string) =>
    new AskAiSettingsService(db, encryption(secret), studyAi as any);
  return { service: create(), create, studyAi, tables };
}

describe('AskAiSettingsService', () => {
  it('uses the Claude CLI until something is saved', async () => {
    expect(await build().service.getConnection('w1')).toEqual({
      provider: 'claude-cli',
      model: null,
      apiKey: null,
    });
  });

  it('stores the key encrypted and never returns it', async () => {
    const { service, tables } = build();
    const settings = await service.update(
      { provider: 'anthropic-api', apiKey: 'test-key' },
      'w1',
    );

    const [{ encryptedApiKey }] = tables.askAiKeys;
    expect(settings.savedKeys).toEqual(['anthropic-api']);
    expect(JSON.stringify(settings)).not.toContain('test-key');
    expect(JSON.stringify(settings)).not.toContain(encryptedApiKey);
    expect(encryptedApiKey).not.toContain('test-key');
    expect((await service.getConnection('w1')).apiKey).toBe('test-key');
  });

  it('keeps the saved key when only the model changes', async () => {
    const { service, studyAi } = build();
    await service.update({ provider: 'anthropic-api', apiKey: 'k1' }, 'w1');
    await service.update({ provider: 'anthropic-api', model: 'm' }, 'w1');

    expect(studyAi.check).toHaveBeenLastCalledWith({
      provider: 'anthropic-api',
      model: 'm',
      apiKey: 'k1',
    });
    expect((await service.getConnection('w1')).apiKey).toBe('k1');
  });

  it('keeps the key for later but does not send it when a CLI is used', async () => {
    const { service, studyAi } = build();
    await service.update({ provider: 'anthropic-api', apiKey: 'k1' }, 'w1');
    const settings = await service.update({ provider: 'codex-cli' }, 'w1');

    expect(settings.savedKeys).toEqual(['anthropic-api']);
    expect(studyAi.check.mock.calls[1][0].apiKey).toBeNull();
    expect((await service.getConnection('w1')).apiKey).toBeNull();
  });

  it('keeps one key per company and sends only the chosen one', async () => {
    const { service } = build();
    await service.update({ provider: 'gemini-api', apiKey: 'g' }, 'w1');
    await service.update({ provider: 'deepseek-api', apiKey: 'd' }, 'w1');
    expect((await service.getConnection('w1')).apiKey).toBe('d');

    await service.update({ provider: 'gemini-api' }, 'w1');
    expect((await service.getConnection('w1')).apiKey).toBe('g');
    expect((await service.getConnection('w2')).apiKey).toBeNull();
  });

  it('never uses the key of another company', async () => {
    const { service, studyAi } = build();
    await service.update({ provider: 'gemini-api', apiKey: 'g' }, 'w1');
    await expect(
      service.update({ provider: 'deepseek-api' }, 'w1'),
    ).rejects.toMatchObject({ status: 400 });
    expect(studyAi.check).toHaveBeenCalledTimes(1);
  });

  it('removes a key that is not in use', async () => {
    const { service } = build();
    await service.update({ provider: 'gemini-api', apiKey: 'g' }, 'w1');
    await expect(service.removeKey('gemini-api', 'w1')).rejects.toMatchObject({
      status: 400,
    });

    await service.update({ provider: 'deepseek-api', apiKey: 'd' }, 'w1');
    const settings = await service.removeKey('gemini-api', 'w1');
    expect(settings.savedKeys).toEqual(['deepseek-api']);
  });

  it('saves nothing when the key is refused', async () => {
    const { service, studyAi, tables } = build();
    studyAi.check.mockRejectedValue(new Error('not valid'));

    await expect(
      service.update({ provider: 'anthropic-api', apiKey: 'bad' }, 'w1'),
    ).rejects.toThrow('not valid');
    expect(tables).toEqual({ askAiSettings: [], askAiKeys: [] });
  });

  it('asks for a key when there is none', async () => {
    await expect(
      build().service.update({ provider: 'anthropic-api' }, 'w1'),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('explains a key that can no longer be decrypted', async () => {
    const { service, create } = build();
    await service.update({ provider: 'anthropic-api', apiKey: 'k1' }, 'w1');

    await expect(
      create('b'.repeat(32)).getConnection('w1'),
    ).rejects.toMatchObject({ status: 503 });
  });
});
