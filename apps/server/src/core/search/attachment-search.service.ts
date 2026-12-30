import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { AttachmentType } from '../attachment/attachment.constants';
import { SearchDTO } from './dto/search.dto';
import { getHighlightTerms, highlightTerms } from './highlight';
import { buildSearchTsquery } from './search.utils';

const EXCERPT_LEAD = 60;
const EXCERPT_LENGTH = 240;
// Keep the scan for excerpts short when many long files match
const MAX_SCANNED_CHARS = 1_000_000;
const MAX_TERMS = 10;

@Injectable()
export class AttachmentSearchService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly spaceMemberRepo: SpaceMemberRepo,
    private readonly pagePermissionRepo: PagePermissionRepo,
  ) {}

  async search(
    params: SearchDTO,
    { userId, workspaceId }: { userId: string; workspaceId: string },
  ) {
    const query = params.query?.trim() ?? '';
    if (!query && !params.creatorId) return { items: [] };

    const spaceIds = params.spaceId
      ? [params.spaceId]
      : this.spaceMemberRepo.getUserSpaceIdsQuery(userId, {
          excludeArchived: !params.includeArchived,
        });
    const tsquery = params.titleOnly ? null : buildSearchTsquery(query);
    // uploads store spaces and # in a file name as _
    const namePattern = `%${query.replace(/[_#]/g, ' ').replace(/[\\%]/g, '\\$&')}%`;
    const nameMatches = sql<boolean>`lower(f_unaccent(translate(attachments.file_name, '_#', '  '))) like lower(f_unaccent(${namePattern}))`;

    const rows = await this.db
      .selectFrom('attachments')
      .innerJoin('pages', 'pages.id', 'attachments.pageId')
      .innerJoin('spaces', 'spaces.id', 'pages.spaceId')
      .select([
        'attachments.id',
        'attachments.fileName',
        'attachments.pageId',
        'attachments.creatorId',
        'attachments.createdAt',
        'attachments.updatedAt',
        'pages.title as pageTitle',
        'pages.slugId as pageSlugId',
        'spaces.id as spaceId',
        'spaces.name as spaceName',
        'spaces.slug as spaceSlug',
        'spaces.logo as spaceIcon',
        'spaces.archivedAt as spaceArchivedAt',
      ])
      // a file whose name matches comes before files that only mention the words
      .select(
        query
          ? sql<number>`(case when ${nameMatches} then 1 else 0 end) + ${
              tsquery
                ? sql`coalesce(ts_rank(attachments.tsv, ${tsquery}), 0)`
                : sql`0`
            }`.as('rank')
          : sql<number>`0`.as('rank'),
      )
      .where('attachments.workspaceId', '=', workspaceId)
      .where('attachments.type', '=', AttachmentType.File)
      .where('attachments.diagramType', 'is', null)
      .where('attachments.deletedAt', 'is', null)
      .where('pages.deletedAt', 'is', null)
      .where('pages.workspaceId', '=', workspaceId)
      .where('pages.spaceId', 'in', spaceIds)
      .where(
        this.pagePermissionRepo.canUserAccessPagesExpression(userId, spaceIds),
      )
      .$if(!!params.creatorId, (qb) =>
        qb.where('attachments.creatorId', '=', params.creatorId),
      )
      .$if(!!query, (qb) =>
        qb.where((eb) =>
          tsquery
            ? eb.or([nameMatches, sql<boolean>`attachments.tsv @@ ${tsquery}`])
            : nameMatches,
        ),
      )
      .orderBy('rank', 'desc')
      .orderBy('attachments.updatedAt', 'desc')
      .limit(params.limit || 25)
      .offset(params.offset || 0)
      .execute();

    const excerpts = tsquery
      ? await this.getExcerpts(
          rows.map((row) => row.id),
          query,
          tsquery,
        )
      : new Map<string, string>();

    return {
      items: rows.map((row) => ({
        id: row.id,
        fileName: row.fileName,
        pageId: row.pageId,
        creatorId: row.creatorId,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        rank: row.rank,
        highlight: excerpts.get(row.id) ?? '',
        page: { id: row.pageId, title: row.pageTitle, slugId: row.pageSlugId },
        space: {
          id: row.spaceId,
          name: row.spaceName,
          slug: row.spaceSlug,
          icon: row.spaceIcon,
          archivedAt: row.spaceArchivedAt,
        },
      })),
    };
  }

  // ts_headline would miss accented words, because the index stores them without accents
  private async getExcerpts(
    attachmentIds: string[],
    query: string,
    tsquery: ReturnType<typeof buildSearchTsquery>,
  ): Promise<Map<string, string>> {
    if (attachmentIds.length === 0) return new Map();

    const { stems } = await this.db
      .selectNoFrom(
        sql<
          string[]
        >`tsvector_to_array(to_tsvector('english', f_unaccent(${query})))`.as(
          'stems',
        ),
      )
      .executeTakeFirstOrThrow();
    if (stems.length === 0) return new Map();
    const terms = getHighlightTerms(query, stems).slice(0, MAX_TERMS);

    const excerpts = await this.db
      .selectFrom('attachments')
      .select('id')
      .select(
        sql<string>`(
          select substring(
            text_content,
            -- removing accents can lengthen the text (… becomes ...), so move back by the difference
            greatest(1, min(position) - length(f_unaccent(left(text_content, min(position)))) + length(left(text_content, min(position))) - ${sql.lit(EXCERPT_LEAD)}),
            ${sql.lit(EXCERPT_LENGTH)}
          )
          from (select lower(f_unaccent(left(text_content, ${sql.lit(MAX_SCANNED_CHARS)}))) as folded offset 0) as source,
            unnest(${terms}::text[]) as term,
            lateral (
              select coalesce(nullif(strpos(' ' || folded, ' ' || term), 0), nullif(strpos(folded, term), 0)) as position
            ) as matches
        )`.as('excerpt'),
      )
      .where('id', 'in', attachmentIds)
      .where(sql<boolean>`tsv @@ ${tsquery}`)
      .execute();

    return new Map(
      excerpts.map(({ id, excerpt }) => [
        id,
        excerpt ? highlightTerms(excerpt, terms) : '',
      ]),
    );
  }
}
