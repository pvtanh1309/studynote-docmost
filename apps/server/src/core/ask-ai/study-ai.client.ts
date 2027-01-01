import {
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EnvironmentService } from '../../integrations/environment/environment.service';
import { AskAiMessageDto } from './ask-ai.dto';

// longer than the limit in study-ai, so that its own error message arrives
const TIMEOUT_MS = 200_000;
const FORWARDED_STATUSES = [429, 502, 503, 504];

const toWellFormed = (text: string) => text.replace(/\p{Cs}/gu, '\uFFFD');

export const AI_PROVIDERS = [
  'claude-cli',
  'codex-cli',
  'anthropic-api',
] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export type AiConnection = {
  provider: AiProvider;
  // null for the default of study-ai
  model: string | null;
  apiKey: string | null;
};

export type AiProviderInfo = {
  id: AiProvider;
  available: boolean;
  defaultModel: string | null;
  models: { id: string; name: string }[];
};

export type StudyAiSource = {
  id: number;
  title: string;
  text: string;
  currently_open: boolean;
};

// study-ai repeats the body in validation errors, so the key goes in a header
function getConnectionHeaders({ provider, model, apiKey }: AiConnection) {
  return {
    'X-AI-Provider': provider,
    ...(model && { 'X-AI-Model': model }),
    ...(apiKey && { 'X-AI-Key': apiKey }),
  };
}

@Injectable()
export class StudyAiClient {
  private readonly logger = new Logger(StudyAiClient.name);

  constructor(private readonly environmentService: EnvironmentService) {}

  async getQueries(
    question: string,
    history: AskAiMessageDto[],
    connection: AiConnection,
  ): Promise<string[]> {
    const { queries } = await this.request<{ queries: string[] }>(
      '/v1/queries',
      { connection, body: { question, history } },
    );
    return queries;
  }

  async getAnswer(
    question: string,
    history: AskAiMessageDto[],
    sources: StudyAiSource[],
    connection: AiConnection,
  ): Promise<string> {
    const { answer } = await this.request<{ answer: string }>('/v1/answers', {
      connection,
      body: { question, history, sources },
    });
    return answer;
  }

  async getProviders(): Promise<AiProviderInfo[]> {
    const { providers } = await this.request<{
      providers: (Omit<AiProviderInfo, 'defaultModel'> & {
        default_model: string | null;
      })[];
    }>('/v1/providers');
    return providers.map(({ default_model: defaultModel, ...provider }) => ({
      ...provider,
      defaultModel,
    }));
  }

  /** Fails when the key is wrong or the CLI is missing. */
  async check(connection: AiConnection): Promise<void> {
    await this.request('/v1/check', { connection, body: {} });
  }

  private async request<T>(
    path: string,
    options?: { connection: AiConnection; body: unknown },
  ): Promise<T> {
    const baseUrl = this.environmentService.getStudyAiUrl();
    if (!baseUrl) {
      throw new ServiceUnavailableException('Ask AI is not configured');
    }

    let status: number;
    let data: any;
    try {
      const response = await fetch(`${baseUrl.replace(/\/+$/, '')}${path}`, {
        ...(options && {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getConnectionHeaders(options.connection),
          },
          // cutting a text can leave half an emoji, which is not valid UTF-8
          body: JSON.stringify(options.body, (_key, value) =>
            typeof value === 'string' ? toWellFormed(value) : value,
          ),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      data = status === 204 ? undefined : await response.json();
    } catch (err) {
      this.logger.error({ err }, 'study-ai request failed');
      throw new ServiceUnavailableException('The AI service is not running');
    }

    if (status === 200 || status === 204) return data;
    this.logger.error(`study-ai responded with ${status}`);
    if (
      FORWARDED_STATUSES.includes(status) &&
      typeof data?.detail === 'string'
    ) {
      throw new HttpException(data.detail, status);
    }
    throw new HttpException('The AI service could not answer', 502);
  }
}
