import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  AI_PROVIDERS,
  AiProvider,
  API_KEY_PROVIDERS,
  ApiKeyProvider,
} from './study-ai.client';

export class AskAiMessageDto {
  @IsIn(['user', 'assistant'])
  role: 'user' | 'assistant';

  @IsString()
  @MaxLength(4000)
  content: string;
}

export class AskAiDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  question: string;

  // id or slug id of the page that is open
  @IsOptional()
  @IsString()
  @MaxLength(100)
  pageId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AskAiMessageDto)
  history?: AskAiMessageDto[];
}

export class UpdateAskAiSettingsDto {
  @IsIn(AI_PROVIDERS)
  provider: AiProvider;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/)
  model?: string | null;

  // left out to keep the saved key; it is sent on as a header, so no spaces or line breaks
  @IsOptional()
  @IsString()
  @Matches(/^[\x21-\x7e]{1,500}$/, { message: 'This is not a valid API key' })
  apiKey?: string;
}

export class RemoveAskAiKeyDto {
  @IsIn(API_KEY_PROVIDERS)
  provider: ApiKeyProvider;
}

export class AskAiUsageDto {
  // left out for all time; the browser knows when the day of the user starts
  @IsOptional()
  @IsISO8601({ strict: true })
  since?: string;
}
