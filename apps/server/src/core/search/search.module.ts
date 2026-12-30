import { Module } from '@nestjs/common';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';
import { AttachmentSearchController } from './attachment-search.controller';
import { AttachmentSearchService } from './attachment-search.service';
import { PublicSpaceModule } from '../public-space/public-space.module';
import { ShareModule } from '../share/share.module';

@Module({
  imports: [PublicSpaceModule, ShareModule],
  controllers: [SearchController, AttachmentSearchController],
  providers: [SearchService, AttachmentSearchService],
  exports: [SearchService, AttachmentSearchService],
})
export class SearchModule {}
