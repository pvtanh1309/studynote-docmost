import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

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
