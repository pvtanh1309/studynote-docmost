import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import postgres = require('postgres');
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import type { DbInterface } from '@docmost/db/types/db.interface';
import { AttachmentIndexService } from '../attachment/services/attachment-index.service';
import { AttachmentSearchService } from './attachment-search.service';

// Needs a migrated database, for example a throwaway Postgres container
const databaseUrl = process.env.SEARCH_TEST_DATABASE_URL;

(databaseUrl ? describe : describe.skip)('attachment search', () => {
  let db: Kysely<DbInterface>;
  let service: AttachmentSearchService;
  let files: Map<string, string>;
  const workspaceId = randomUUID();
  const reader = randomUUID();
  const author = randomUUID();
  const openSpace = randomUUID();
  const privateSpace = randomUUID();
  const archivedSpace = randomUUID();

  const search = async (query: string, params: object = {}) =>
    (
      await service.search({ query, ...params } as any, {
        userId: reader,
        workspaceId,
      })
    ).items;
  const names = async (query: string, params: object = {}) =>
    (await search(query, params)).map((item) => item.fileName);

  async function addPage(spaceId: string, values: object = {}) {
    const id = randomUUID();
    await db
      .insertInto('pages')
      .values({
        id,
        slugId: id.slice(0, 10),
        title: 'Notes',
        spaceId,
        workspaceId,
        creatorId: author,
        ...values,
      })
      .execute();
    return id;
  }

  async function addFile(
    pageId: string,
    fileName: string,
    text: string,
    values: object = {},
  ) {
    const id = randomUUID();
    files.set(id, text);
    await db
      .insertInto('attachments')
      .values({
        id,
        fileName,
        filePath: id,
        fileExt: '.txt',
        type: 'file',
        pageId,
        spaceId: openSpace,
        workspaceId,
        creatorId: author,
        ...values,
      })
      .execute();
    const indexer = new AttachmentIndexService(
      {
        findById: async () => ({ id, fileExt: '.txt', filePath: id }),
      } as any,
      { read: async (path: string) => Buffer.from(files.get(path)) } as any,
      db as any,
    );
    await indexer.indexAttachment(id);
    return id;
  }

  beforeAll(async () => {
    files = new Map();
    db = new Kysely<DbInterface>({
      dialect: new PostgresJSDialect({ postgres: postgres(databaseUrl) }),
      plugins: [new CamelCasePlugin()],
    });
    service = new AttachmentSearchService(
      db as any,
      new SpaceMemberRepo(db as any, null, null, null),
      new PagePermissionRepo(db as any, null, null),
    );

    await db
      .insertInto('workspaces')
      .values({ id: workspaceId, name: 'Test' })
      .execute();
    await db
      .insertInto('users')
      .values(
        [reader, author].map((id) => ({
          id,
          email: `${id}@example.com`,
          workspaceId,
        })),
      )
      .execute();
    await db
      .insertInto('spaces')
      .values(
        [openSpace, privateSpace, archivedSpace].map((id) => ({
          id,
          name: 'Space',
          slug: id,
          workspaceId,
          archivedAt: id === archivedSpace ? new Date() : null,
        })),
      )
      .execute();
    await db
      .insertInto('spaceMembers')
      .values(
        [openSpace, archivedSpace].map((spaceId) => ({
          userId: reader,
          spaceId,
          role: 'reader',
        })),
      )
      .execute();
  });

  afterEach(async () => {
    await db.deleteFrom('pages').where('workspaceId', '=', workspaceId).execute();
  });

  afterAll(async () => {
    await db.deleteFrom('workspaces').where('id', '=', workspaceId).execute();
    await db.destroy();
  });

  it('finds a file by its text and shows where it matched', async () => {
    const pageId = await addPage(openSpace);
    await addFile(
      pageId,
      'lecture.txt',
      `${'filler '.repeat(60_000)}Bài giảng về Đại số tuyến tính <script>`,
    );

    const [result] = await search('dai so tuyen');

    expect(result).toMatchObject({
      fileName: 'lecture.txt',
      page: { id: pageId, title: 'Notes' },
      space: { id: openSpace, archivedAt: null },
    });
    expect(result.highlight).toContain(
      '<b>Đại</b> số <b>tuyến</b> tính &lt;script&gt;',
    );
  });

  it('matches word forms and half typed words', async () => {
    await addFile(await addPage(openSpace), 'a.txt', 'We study running costs');

    expect((await search('studies run'))[0].highlight).toContain('<b>running</b>');
    expect((await search('study'))[0].highlight).toContain('<b>study</b>');
    expect(await names('cos')).toEqual(['a.txt']);
  });

  it('puts file name matches first and can search names only', async () => {
    const pageId = await addPage(openSpace);
    await addFile(pageId, 'other.txt', 'kubernetes '.repeat(50));
    await addFile(pageId, 'Kubernetes_100%.txt', 'nothing');

    expect(await names('kubernetes')).toEqual([
      'Kubernetes_100%.txt',
      'other.txt',
    ]);
    expect(await names('kubernetes', { titleOnly: true })).toEqual([
      'Kubernetes_100%.txt',
    ]);
    expect(await names('100%')).toEqual(['Kubernetes_100%.txt']);
    expect(await names('%')).toEqual(['Kubernetes_100%.txt']);
  });

  it('finds a name typed with spaces when it was stored with underscores', async () => {
    await addFile(await addPage(openSpace), 'Báo_cáo_1.txt', 'nothing');

    expect(await names('bao cao 1')).toEqual(['Báo_cáo_1.txt']);
    expect(await names('Báo_cáo#1')).toEqual(['Báo_cáo_1.txt']);
  });

  it('shows the match after characters that grow without accents', async () => {
    await addFile(
      await addPage(openSpace),
      'dots.txt',
      `${'wait… '.repeat(200)}the cloud ends here`,
    );

    expect((await search('cloud'))[0].highlight).toContain('<b>cloud</b>');
  });

  it('leaves out files the user cannot open', async () => {
    await addFile(await addPage(privateSpace), 'other-space.txt', 'secret');
    await addFile(
      await addPage(openSpace, { deletedAt: new Date() }),
      'trash.txt',
      'secret',
    );
    const pageId = await addPage(openSpace);
    await addFile(pageId, 'deleted.txt', 'secret', { deletedAt: new Date() });
    await addFile(pageId, 'diagram.txt', 'secret', { diagramType: 'drawio' });

    const restricted = await addPage(openSpace);
    await db
      .insertInto('pageAccess')
      .values({
        pageId: restricted,
        spaceId: openSpace,
        workspaceId,
        accessLevel: 'restricted',
      })
      .execute();
    await addFile(
      await addPage(openSpace, { parentPageId: restricted }),
      'restricted.txt',
      'secret',
    );

    expect(await names('secret')).toEqual([]);
    expect(await names('secret', { spaceId: openSpace })).toEqual([]);
  });

  it('follows the page when it moved to a space the user cannot open', async () => {
    const pageId = await addPage(privateSpace);
    await addFile(pageId, 'moved.txt', 'secret', { spaceId: openSpace });

    expect(await names('secret')).toEqual([]);
  });

  it('searches archived spaces only when asked', async () => {
    await addFile(await addPage(archivedSpace), 'old.txt', 'cloud');

    expect(await names('cloud')).toEqual([]);
    expect(await names('cloud', { includeArchived: true })).toEqual([
      'old.txt',
    ]);
  });

  it('lists the files of a creator without a query', async () => {
    await addFile(await addPage(openSpace), 'mine.txt', 'x', {
      creatorId: reader,
    });
    await addFile(await addPage(openSpace), 'other.txt', 'x');

    expect(await names('', { creatorId: reader })).toEqual(['mine.txt']);
    expect(await names('')).toEqual([]);
  });

  it('indexes text with too many different words for one index entry', async () => {
    const words = Array.from({ length: 200_000 }, (_, i) =>
      (i * 7919).toString(36).padStart(8, 'q'),
    );
    await addFile(await addPage(openSpace), 'log.txt', words.join(' '));

    expect(await names(words[10])).toEqual(['log.txt']);
  });
});
