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
  AiProviderInfo,
  StudyAiClient,
} from './study-ai.client';

export type AskAiSettings = Omit<AiConnection, 'apiKey'> & {
  hasApiKey: boolean;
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

  /** What the settings window shows; the key itself never leaves the server. */
  async getSettings(workspaceId: string): Promise<AskAiSettings> {
    const [row, providers] = await Promise.all([
      this.find(workspaceId),
      this.studyAi.getProviders(),
    ]);
    return {
      provider: row?.provider ?? 'claude-cli',
      model: row?.model ?? null,
      hasApiKey: !!row?.encryptedApiKey,
      providers,
    };
  }

  async getConnection(workspaceId: string): Promise<AiConnection> {
    const row = await this.find(workspaceId);
    if (!row) return { provider: 'claude-cli', model: null, apiKey: null };
    return {
      provider: row.provider,
      model: row.model,
      // the CLIs have no use for the key, so they do not get it
      apiKey:
        row.provider === 'anthropic-api' && row.encryptedApiKey
          ? this.decrypt(row.encryptedApiKey)
          : null,
    };
  }

  async update(
    { provider, model = null, apiKey, removeApiKey }: UpdateAskAiSettingsDto,
    workspaceId: string,
  ): Promise<AskAiSettings> {
    const usesKey = provider === 'anthropic-api';
    if (usesKey && removeApiKey) {
      throw new BadRequestException('Choose a CLI before removing the API key');
    }

    const saved = (await this.find(workspaceId))?.encryptedApiKey ?? null;
    if (usesKey && !apiKey && !saved) {
      throw new BadRequestException('Enter an API key');
    }

    await this.studyAi.check({
      provider,
      model,
      apiKey: usesKey ? (apiKey ?? this.decrypt(saved)) : null,
    });

    const values = {
      provider,
      model,
      encryptedApiKey: removeApiKey
        ? null
        : usesKey && apiKey
          ? this.encryptionService.encrypt(
              apiKey,
              EncryptionPurpose.ASK_AI_API_KEY,
            )
          : saved,
      updatedAt: new Date(),
    };
    await this.db
      .insertInto('askAiSettings')
      .values({ workspaceId, ...values })
      .onConflict((oc) => oc.column('workspaceId').doUpdateSet(values))
      .execute();
    return this.getSettings(workspaceId);
  }

  private async find(workspaceId: string) {
    const row = await this.db
      .selectFrom('askAiSettings')
      .select(['provider', 'model', 'encryptedApiKey'])
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
    return row && { ...row, provider: row.provider as AiConnection['provider'] };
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
