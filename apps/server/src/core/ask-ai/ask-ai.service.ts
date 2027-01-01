import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { User } from '@docmost/db/types/entity.types';
import { PageAccessService } from '../page/page-access/page-access.service';
import { AttachmentSearchService } from '../search/attachment-search.service';
import { SearchDTO } from '../search/dto/search.dto';
import { SearchService } from '../search/search.service';
import { AttachmentType } from '../attachment/attachment.constants';
import { AskAiDto } from './ask-ai.dto';
import { AskAiSettingsService } from './ask-ai-settings.service';
import { AskAiUsageService } from './ask-ai-usage.service';
import { getTerms, selectPassages } from './passages';
import { AiProvider, AiUsage, StudyAiClient } from './study-ai.client';

const RESULTS_PER_QUERY = 5;
const MAX_FOUND_SOURCES = 7;
const MAX_OPEN_PAGE_FILES = 3;
const MAX_TITLE_LENGTH = 500;
const FOUND_SOURCE_LENGTH = 3_000;
const OPEN_PAGE_LENGTH = 12_000;
const MAX_READ_CHARS = 1_000_000;
// [1] or [1, 3]
const CITATION = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

export type AskAiSource = {
  id: number;
  type: 'page' | 'attachment';
  title: string;
  pageSlugId: string;
  pageTitle: string;
  spaceSlug: string;
};

export type AskAiUsage = {
  provider: AiProvider;
  tokens: number;
  costUsd: number | null;
};

type Candidate = Omit<AskAiSource, 'id'> & { recordId: string };

@Injectable()
export class AskAiService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly searchService: SearchService,
    private readonly attachmentSearchService: AttachmentSearchService,
    private readonly pageRepo: PageRepo,
    private readonly pageAccessService: PageAccessService,
    private readonly studyAi: StudyAiClient,
    private readonly settingsService: AskAiSettingsService,
    private readonly usageService: AskAiUsageService,
  ) {}

  async ask(
    { question, pageId, history = [] }: AskAiDto,
    user: User,
  ): Promise<{
    answer: string | null;
    sources: AskAiSource[];
    usage: AskAiUsage;
  }> {
    const connection = await this.settingsService.getConnection(
      user.workspaceId,
    );
    const { provider } = connection;
    const usage: AskAiUsage = { provider, tokens: 0, costUsd: 0 };
    const addUsage = async (call: AiUsage) => {
      usage.tokens += call.inputTokens + call.outputTokens;
      usage.costUsd =
        usage.costUsd === null || call.costUsd === null
          ? null
          : usage.costUsd + call.costUsd;
      await this.usageService.record(user.workspaceId, provider, call);
    };

    const [queries, openPage] = await Promise.all([
      this.studyAi
        .getQueries(question, history, connection)
        .then(async (result) => {
          await addUsage(result.usage);
          return result.queries;
        }),
      pageId ? this.getOpenPage(pageId, user) : null,
    ]);
    // a page may hold nothing but an embedded file
    const open = openPage
      ? [openPage, ...(await this.getPageFiles(openPage))]
      : [];
    const openIds = new Set(open.map(({ recordId }) => recordId));
    const found = (await this.search(queries, user))
      .filter(({ recordId }) => !openIds.has(recordId))
      .slice(0, MAX_FOUND_SOURCES);
    const candidates = [...open, ...found];

    const terms = await this.getStems(getTerms([question, ...queries]));
    const texts = await this.getTexts(candidates);
    const sources = candidates
      .map((candidate) => {
        const isOpen = openIds.has(candidate.recordId);
        return {
          candidate,
          isOpen,
          text: selectPassages(
            texts.get(candidate.recordId) ?? '',
            terms,
            isOpen ? OPEN_PAGE_LENGTH : FOUND_SOURCE_LENGTH,
          ),
        };
      })
      .filter(({ text }) => text)
      .map((source, index) => ({ ...source, id: index + 1 }));
    if (sources.length === 0) return { answer: null, sources: [], usage };

    const { answer, usage: answerUsage } = await this.studyAi.getAnswer(
      question,
      history,
      sources.map(({ id, candidate, text, isOpen }) => ({
        id,
        title: (candidate.type === 'attachment'
          ? `${candidate.title} (file in page "${candidate.pageTitle}")`
          : candidate.title
        ).slice(0, MAX_TITLE_LENGTH),
        text,
        currently_open: isOpen,
      })),
      connection,
    );

    await addUsage(answerUsage);

    const citedIds = new Set(
      [...answer.matchAll(CITATION)].flatMap(([, ids]) =>
        ids.split(',').map(Number),
      ),
    );
    return {
      answer,
      sources: sources
        .filter(({ id }) => citedIds.has(id))
        .map(({ id, candidate: { recordId: _recordId, ...source } }) => ({
          id,
          ...source,
        })),
      usage,
    };
  }

  private async getOpenPage(
    pageId: string,
    user: User,
  ): Promise<Candidate | null> {
    const page = await this.pageRepo.findById(pageId, { includeSpace: true });
    if (!page || page.deletedAt || page.workspaceId !== user.workspaceId) {
      return null;
    }
    try {
      await this.pageAccessService.validateCanView(page, user);
    } catch (err) {
      if (
        err instanceof ForbiddenException ||
        // thrown for a space the user is not in
        err instanceof NotFoundException
      ) {
        return null;
      }
      throw err;
    }
    return this.toPageCandidate(page);
  }

  private async getPageFiles(page: Candidate): Promise<Candidate[]> {
    const files = await this.db
      .selectFrom('attachments')
      .select(['id', 'fileName'])
      .where('pageId', '=', page.recordId)
      .where('type', '=', AttachmentType.File)
      .where('diagramType', 'is', null)
      .where('deletedAt', 'is', null)
      .where('textContent', '!=', '')
      .orderBy('createdAt', 'desc')
      .limit(MAX_OPEN_PAGE_FILES)
      .execute();
    return files.map((file) => ({
      ...page,
      recordId: file.id,
      type: 'attachment',
      title: file.fileName,
    }));
  }

  /** The search matches word stems, so passages have to be chosen by stem too. */
  private async getStems(words: string[]): Promise<string[]> {
    if (words.length === 0) return [];
    const { stems } = await this.db
      .selectNoFrom(
        sql<
          string[]
        >`tsvector_to_array(to_tsvector('english', f_unaccent(${words.join(' ')})))`.as(
          'stems',
        ),
      )
      .executeTakeFirstOrThrow();
    // "study" and "studies" both have the stem "studi"
    return stems.length > 0
      ? stems.map((stem) => stem.replace(/(?<=[a-z]{3})i$/, ''))
      : words;
  }

  private async search(queries: string[], user: User): Promise<Candidate[]> {
    const context = { userId: user.id, workspaceId: user.workspaceId };
    const resultLists = await Promise.all(
      queries.flatMap((query) => {
        const params = { query, limit: RESULTS_PER_QUERY } as SearchDTO;
        return [
          this.searchService
            .searchPage(params, context)
            .then(({ items }) =>
              items.map((page) => this.toPageCandidate(page)),
            ),
          this.attachmentSearchService
            .search(params, context)
            .then(({ items }) =>
              items.map(
                (item): Candidate => ({
                  recordId: item.id,
                  type: 'attachment',
                  title: item.fileName,
                  pageSlugId: item.page.slugId,
                  pageTitle: item.page.title || 'Untitled',
                  spaceSlug: item.space.slug,
                }),
              ),
            ),
        ];
      }),
    );

    // ranks of different searches cannot be compared, so add up the positions instead
    const scored = new Map<string, { candidate: Candidate; score: number }>();
    for (const list of resultLists) {
      list.forEach((candidate, position) => {
        const entry = scored.get(candidate.recordId) ?? { candidate, score: 0 };
        entry.score += 1 / (position + 5);
        scored.set(candidate.recordId, entry);
      });
    }
    return [...scored.values()]
      .sort((a, b) => b.score - a.score)
      .map(({ candidate }) => candidate);
  }

  private toPageCandidate(page: any): Candidate {
    const title = page.title || 'Untitled';
    return {
      recordId: page.id,
      type: 'page',
      title,
      pageSlugId: page.slugId,
      pageTitle: title,
      spaceSlug: page.space.slug,
    };
  }

  private async getTexts(
    candidates: Candidate[],
  ): Promise<Map<string, string>> {
    const idsOf = (type: Candidate['type']) =>
      candidates.filter((c) => c.type === type).map((c) => c.recordId);
    const read = async (table: 'pages' | 'attachments', ids: string[]) =>
      ids.length === 0
        ? []
        : this.db
            .selectFrom(table)
            .select('id')
            .select(
              sql<string>`left(text_content, ${sql.lit(MAX_READ_CHARS)})`.as(
                'text',
              ),
            )
            .where('id', 'in', ids)
            .execute();

    const rows = await Promise.all([
      read('pages', idsOf('page')),
      read('attachments', idsOf('attachment')),
    ]);
    return new Map(rows.flat().map((row) => [row.id, row.text ?? '']));
  }
}
