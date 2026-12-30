import { Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { AttachmentRepo } from '@docmost/db/repos/attachment/attachment.repo';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { StorageService } from '../../../integrations/storage/storage.service';
import { extractFileText, isSearchableFile } from '../attachment-text';

// Postgres limits a tsvector to 1 MB, which only text with few repeated words reaches
const INDEXED_CHARS = [2_000_000, 400_000, 100_000];
const PROGRAM_LIMIT_EXCEEDED = '54000';

@Injectable()
export class AttachmentIndexService {
  private readonly logger = new Logger(AttachmentIndexService.name);

  constructor(
    private readonly attachmentRepo: AttachmentRepo,
    private readonly storageService: StorageService,
    @InjectKysely() private readonly db: KyselyDB,
  ) {}

  /** Stores the text of a file so that search can find it. */
  async indexAttachment(attachmentId: string): Promise<void> {
    const attachment = await this.attachmentRepo.findById(attachmentId);
    if (
      !attachment ||
      attachment.deletedAt ||
      !isSearchableFile(attachment.fileExt)
    ) {
      return;
    }

    const buffer = await this.storageService.read(attachment.filePath);

    let text = '';
    try {
      text = await extractFileText(buffer, attachment.fileExt);
    } catch (err) {
      // Retrying cannot fix a damaged or encrypted file; its name stays searchable
      this.logger.warn(
        `Could not read the text of attachment ${attachmentId}: ${err}`,
      );
    }

    for (const maxChars of INDEXED_CHARS) {
      try {
        await this.saveText(attachmentId, text.slice(0, maxChars));
        return;
      } catch (err: any) {
        if (err?.code !== PROGRAM_LIMIT_EXCEEDED) throw err;
      }
    }
    throw new Error(`The text of attachment ${attachmentId} is too varied`);
  }

  private async saveText(attachmentId: string, text: string): Promise<void> {
    await this.db
      .updateTable('attachments')
      .set({
        textContent: text,
        tsv: sql<string>`to_tsvector('english', f_unaccent(${text}))`,
        indexedAt: new Date(),
      })
      .where('id', '=', attachmentId)
      .execute();
  }
}
