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

export type StudyAiSource = {
  id: number;
  title: string;
  text: string;
  currently_open: boolean;
};

@Injectable()
export class StudyAiClient {
  private readonly logger = new Logger(StudyAiClient.name);

  constructor(private readonly environmentService: EnvironmentService) {}

  async getQueries(
    question: string,
    history: AskAiMessageDto[],
  ): Promise<string[]> {
    const { queries } = await this.post<{ queries: string[] }>('/v1/queries', {
      question,
      history,
    });
    return queries;
  }

  async getAnswer(
    question: string,
    history: AskAiMessageDto[],
    sources: StudyAiSource[],
  ): Promise<string> {
    const { answer } = await this.post<{ answer: string }>('/v1/answers', {
      question,
      history,
      sources,
    });
    return answer;
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const baseUrl = this.environmentService.getStudyAiUrl();
    if (!baseUrl) {
      throw new ServiceUnavailableException('Ask AI is not configured');
    }

    let status: number;
    let data: any;
    try {
      const response = await fetch(`${baseUrl.replace(/\/+$/, '')}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // cutting a text can leave half an emoji, which is not valid UTF-8
        body: JSON.stringify(body, (_key, value) =>
          typeof value === 'string' ? toWellFormed(value) : value,
        ),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      data = await response.json();
    } catch (err) {
      this.logger.error({ err }, 'study-ai request failed');
      throw new ServiceUnavailableException('The AI service is not running');
    }

    if (status === 200) return data;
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
