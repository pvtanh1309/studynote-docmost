import { Module } from '@nestjs/common';
import { SearchModule } from '../search/search.module';
import { AskAiController } from './ask-ai.controller';
import { AskAiService } from './ask-ai.service';
import { StudyAiClient } from './study-ai.client';

@Module({
  imports: [SearchModule],
  controllers: [AskAiController],
  providers: [AskAiService, StudyAiClient],
})
export class AskAiModule {}
