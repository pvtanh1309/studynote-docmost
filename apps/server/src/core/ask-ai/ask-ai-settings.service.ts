import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import {
  EncryptionPurpose,
  EncryptionService,
} from '../../integrations/encryption/encryption.service';
import { UpdateAskAiSettingsDto } from './ask-ai.dto';
import {
  AiConnection,
  AiProvider,
  AiProviderInfo,
  ApiKeyProvider,
  StudyAiClient,
  usesApiKey,
} from './study-ai.client';

export type AskAiSettings = Omit<AiConnection, 'apiKey'> & {
  savedKeys: AiProvider[];
  providers: AiProviderInfo[];
};

@Injectable()
export class AskAiSettingsService {
  private readonly logger = new Logger(AskAiSettingsService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly encryptionService: EncryptionService,
    private readonly studyAi: StudyAiClient,
  ) {}

  /** What the settings window shows; the keys themselves never leave the server. */
  async getSettings(workspaceId: string): Promise<AskAiSettings> {
    const [choice, keys, providers] = await Promise.all([
      this.getChoice(workspaceId),
      this.db
        .selectFrom('askAiKeys')
        .select('provider')
        .where('workspaceId', '=', workspaceId)
        .execute(),
      this.studyAi.getProviders(),
    ]);
    return {
      ...choice,
      savedKeys: keys.map(({ provider }) => provider as AiProvider),
      providers,
    };
  }

  async getConnection(workspaceId: string): Promise<AiConnection> {
    const choice = await this.getChoice(workspaceId);
    return {
      ...choice,
      // only the chosen company gets its key
      apiKey: usesApiKey(choice.provider)
        ? await this.getKey(workspaceId, choice.provider)
        : null,
    };
  }

  async update(
    { provider, model = null, apiKey: newKey }: UpdateAskAiSettingsDto,
    workspaceId: string,
  ): Promise<AskAiSettings> {
    let apiKey: string | null = null;
    if (usesApiKey(provider)) {
      apiKey = newKey ?? (await this.getKey(workspaceId, provider));
      if (!apiKey) throw new BadRequestException('Enter an API key');
    }
    await this.studyAi.check({ provider, model, apiKey });

    await this.db.transaction().execute(async (trx) => {
      if (newKey && usesApiKey(provider)) {
        const encryptedApiKey = this.encryptionService.encrypt(
          newKey,
          EncryptionPurpose.ASK_AI_API_KEY,
        );
        await trx
          .insertInto('askAiKeys')
          .values({ workspaceId, provider, encryptedApiKey })
          .onConflict((oc) =>
            oc
              .columns(['workspaceId', 'provider'])
              .doUpdateSet({ encryptedApiKey }),
          )
          .execute();
      }
      const values = { provider, model, updatedAt: new Date() };
      await trx
        .insertInto('askAiSettings')
        .values({ workspaceId, ...values })
        .onConflict((oc) => oc.column('workspaceId').doUpdateSet(values))
        .execute();
    });
    return this.getSettings(workspaceId);
  }

  async removeKey(
    provider: ApiKeyProvider,
    workspaceId: string,
  ): Promise<AskAiSettings> {
    if ((await this.getChoice(workspaceId)).provider === provider) {
      throw new BadRequestException(
        'Choose another connection before removing this key',
      );
    }
    await this.db
      .deleteFrom('askAiKeys')
      .where('workspaceId', '=', workspaceId)
      .where('provider', '=', provider)
      .execute();
    return this.getSettings(workspaceId);
  }

  private async getChoice(
    workspaceId: string,
  ): Promise<Omit<AiConnection, 'apiKey'>> {
    const row = await this.db
      .selectFrom('askAiSettings')
      .select(['provider', 'model'])
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
    return {
      provider: (row?.provider as AiProvider) ?? 'claude-cli',
      model: row?.model ?? null,
    };
  }

  private async getKey(
    workspaceId: string,
    provider: ApiKeyProvider,
  ): Promise<string | null> {
    const row = await this.db
      .selectFrom('askAiKeys')
      .select('encryptedApiKey')
      .where('workspaceId', '=', workspaceId)
      .where('provider', '=', provider)
      .executeTakeFirst();
    return row ? this.decrypt(row.encryptedApiKey) : null;
  }

  private decrypt(encrypted: string): string {
    try {
      return this.encryptionService.decrypt(
        encrypted,
        EncryptionPurpose.ASK_AI_API_KEY,
      );
    } catch {
      // happens when APP_SECRET changed after the key was saved
      this.logger.error('The saved Ask AI key cannot be decrypted');
      throw new ServiceUnavailableException(
        'The saved API key cannot be read. Enter it again in the model settings.',
      );
    }
  }
}
