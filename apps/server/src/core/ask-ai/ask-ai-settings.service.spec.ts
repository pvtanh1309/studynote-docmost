import { EncryptionService } from '../../integrations/encryption/encryption.service';
import { AskAiSettingsService } from './ask-ai-settings.service';

const encryption = (secret = 'a'.repeat(32)) =>
  new EncryptionService({ getAppSecret: () => secret } as any);

function build() {
  let row: any;
  const query: any = {
    select: () => query,
    where: () => query,
    executeTakeFirst: async () => row,
  };
  const db = {
    selectFrom: () => query,
    insertInto: () => ({
      values: (values: any) => ({
        onConflict: () => ({
          execute: async () => {
            row = values;
          },
        }),
      }),
    }),
  };
  const studyAi = {
    getProviders: jest.fn().mockResolvedValue([]),
    check: jest.fn().mockResolvedValue(undefined),
  };
  const create = (secret?: string) =>
    new AskAiSettingsService(db as any, encryption(secret), studyAi as any);
  return { service: create(), create, studyAi, getRow: () => row };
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
    const { service, getRow } = build();
    const settings = await service.update(
      { provider: 'anthropic-api', apiKey: 'test-key' },
      'w1',
    );

    expect(settings.hasApiKey).toBe(true);
    expect(JSON.stringify(settings)).not.toContain('test-key');
    expect(JSON.stringify(settings)).not.toContain(getRow().encryptedApiKey);
    expect(getRow().encryptedApiKey).not.toContain('test-key');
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

    expect(settings.hasApiKey).toBe(true);
    expect(studyAi.check.mock.calls[1][0].apiKey).toBeNull();
    expect((await service.getConnection('w1')).apiKey).toBeNull();
  });

  it('removes the key', async () => {
    const { service, getRow } = build();
    await service.update({ provider: 'anthropic-api', apiKey: 'k1' }, 'w1');
    await service.update({ provider: 'claude-cli', removeApiKey: true }, 'w1');

    expect(getRow().encryptedApiKey).toBeNull();
  });

  it('saves nothing when the key is refused', async () => {
    const { service, studyAi, getRow } = build();
    studyAi.check.mockRejectedValue(new Error('not valid'));

    await expect(
      service.update({ provider: 'anthropic-api', apiKey: 'bad' }, 'w1'),
    ).rejects.toThrow('not valid');
    expect(getRow()).toBeUndefined();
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
