import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AskAiController } from './ask-ai.controller';
import { AskAiService } from './ask-ai.service';
import { AskAiUsageService } from './ask-ai-usage.service';
import { AiConnection, AiUsage, StudyAiClient } from './study-ai.client';

const connection: AiConnection = {
  provider: 'claude-cli',
  model: null,
  apiKey: null,
};

const usageOf = (costUsd: number | null): AiUsage => ({
  model: 'm',
  inputTokens: 100,
  cachedInputTokens: 40,
  outputTokens: 10,
  costUsd,
});
const usageResponse = {
  model: 'm',
  input_tokens: 100,
  cached_input_tokens: 40,
  output_tokens: 10,
  cost_usd: 0.5,
};

const user = { id: 'u1', workspaceId: 'w1', role: 'owner' } as any;
const page = (id: string, extra = {}) => ({
  id,
  slugId: `slug-${id}`,
  title: `Page ${id}`,
  workspaceId: 'w1',
  space: { slug: 'general' },
  ...extra,
});
const file = {
  id: 'f1',
  fileName: 'cap.pdf',
  page: { slugId: 'slug-a', title: 'Page a' },
  space: { slug: 'general' },
};

function build(opts: {
  pages?: any[];
  files?: any[];
  texts?: Record<string, string>;
  openPage?: any;
  viewError?: Error;
  pageFiles?: any[];
  stems?: string[];
  answer?: string;
  answerCost?: number | null;
}) {
  const db = {
    selectNoFrom: () => ({
      executeTakeFirstOrThrow: async () => ({ stems: opts.stems ?? [] }),
    }),
    selectFrom: () => {
      let ids: string[] | null = null;
      const query: any = {
        select: () => query,
        where: (column: string, _op: string, value: string[]) => {
          if (column === 'id') ids = value;
          return query;
        },
        orderBy: () => query,
        limit: () => query,
        execute: async () =>
          ids === null
            ? (opts.pageFiles ?? [])
            : ids.map((id) => ({ id, text: opts.texts?.[id] ?? `text ${id}` })),
      };
      return query;
    },
  };
  const studyAi = {
    getQueries: jest.fn().mockResolvedValue({
      queries: ['cap', 'redis'],
      usage: usageOf(0.25),
    }),
    getAnswer: jest.fn().mockResolvedValue({
      answer: opts.answer ?? 'Yes [1]',
      usage: usageOf(opts.answerCost === undefined ? 0.5 : opts.answerCost),
    }),
  };
  const search = {
    searchPage: jest.fn().mockResolvedValue({ items: opts.pages ?? [] }),
  };
  const attachments = {
    search: jest.fn().mockResolvedValue({ items: opts.files ?? [] }),
  };
  const record = jest.fn().mockResolvedValue(undefined);
  const service = new AskAiService(
    db as any,
    search as any,
    attachments as any,
    { findById: async () => opts.openPage } as any,
    {
      validateCanView: async () => {
        if (opts.viewError) throw opts.viewError;
      },
    } as any,
    studyAi as any,
    { getConnection: async () => connection } as any,
    { record } as any,
  );
  const sentIds = () => studyAi.getAnswer.mock.calls[0][2];
  return { service, studyAi, search, attachments, sentIds, record };
}

describe('AskAiService', () => {
  it('searches as the user and returns only the cited sources', async () => {
    const { service, search, attachments, sentIds } = build({
      pages: [page('a'), page('b')],
      files: [file],
      answer: 'Yes [1, 3]',
    });
    const result = await service.ask({ question: 'CAP?' }, user);

    const context = { userId: 'u1', workspaceId: 'w1' };
    expect(search.searchPage).toHaveBeenCalledWith(
      { query: 'cap', limit: 5 },
      context,
    );
    expect(attachments.search).toHaveBeenCalledWith(
      { query: 'redis', limit: 5 },
      context,
    );
    expect(sentIds()).toHaveLength(3);
    expect(result.sources.map(({ id }) => id)).toEqual([1, 3]);
    expect(result.sources[0]).not.toHaveProperty('recordId');
  });

  it('adds up the tokens and records each call', async () => {
    const { service, record } = build({ pages: [page('a')] });
    const { usage } = await service.ask({ question: 'q' }, user);

    expect(usage).toEqual({
      provider: 'claude-cli',
      tokens: 220,
      costUsd: 0.75,
    });
    expect(record.mock.calls).toEqual([
      ['w1', 'claude-cli', usageOf(0.25)],
      ['w1', 'claude-cli', usageOf(0.5)],
    ]);
  });

  it('gives no cost when a part of it is unknown', async () => {
    const { service } = build({ pages: [page('a')], answerCost: null });
    const { usage } = await service.ask({ question: 'q' }, user);
    expect(usage.costUsd).toBeNull();
  });

  it('records the search when the answer fails', async () => {
    const { service, studyAi, record } = build({ pages: [page('a')] });
    studyAi.getAnswer.mockRejectedValue(new Error('limit'));
    await expect(service.ask({ question: 'q' }, user)).rejects.toThrow('limit');
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('puts the open page first and only once', async () => {
    const { service, sentIds } = build({
      openPage: page('b'),
      pages: [page('a'), page('b')],
    });
    await service.ask({ question: 'Summarise this', pageId: 'slug-b' }, user);

    expect(
      sentIds().map((s: any) => [s.id, s.title, s.currently_open]),
    ).toEqual([
      [1, 'Page b', true],
      [2, 'Page a', false],
    ]);
  });

  it.each([
    [
      'the user may not see',
      { openPage: page('x'), viewError: new ForbiddenException() },
    ],
    [
      'is in a space without the user',
      { openPage: page('x'), viewError: new NotFoundException() },
    ],
    ['is in the trash', { openPage: page('x', { deletedAt: new Date() }) }],
    ['is in another workspace', { openPage: page('x', { workspaceId: 'w2' }) }],
    ['does not exist', {}],
  ])('never sends an open page that %s', async (_label, opts) => {
    const { service, studyAi } = build(opts);
    const result = await service.ask({ question: 'q', pageId: 'x' }, user);

    expect(result).toMatchObject({ answer: null, sources: [] });
    expect(result.usage.tokens).toBe(110);
    expect(studyAi.getAnswer).not.toHaveBeenCalled();
  });

  it('reads the files of an open page without text', async () => {
    const { service, sentIds } = build({
      openPage: page('a'),
      pageFiles: [{ id: 'f1', fileName: 'cap.pdf' }],
      files: [file],
      texts: { a: '' },
    });
    await service.ask({ question: 'Summarise this', pageId: 'a' }, user);

    expect(sentIds()).toEqual([
      {
        id: 1,
        title: 'cap.pdf (file in page "Page a")',
        text: 'text f1',
        currently_open: true,
      },
    ]);
  });

  it('chooses passages by word stem', async () => {
    const filler = 'Lorem ipsum dolor sit amet. '.repeat(200);
    const { service, sentIds } = build({
      pages: [page('a')],
      texts: { a: `${filler}One transaction, one study. ${filler}` },
      stems: ['studi', 'transact'],
    });
    await service.ask({ question: 'transactions studies' }, user);
    expect(sentIds()[0].text).toContain('One transaction');
  });

  it('shortens very long titles', async () => {
    const { service, sentIds } = build({
      pages: [page('a', { title: 'x'.repeat(2000) })],
    });
    await service.ask({ question: 'q' }, user);
    expect(sentIds()[0].title).toHaveLength(500);
  });

  it('skips empty documents', async () => {
    const { service, sentIds } = build({
      pages: [page('a'), page('b')],
      texts: { a: '' },
    });
    await service.ask({ question: 'q' }, user);
    expect(sentIds().map((s: any) => s.title)).toEqual(['Page b']);
  });
});

describe('AskAiUsageService', () => {
  it('still answers when the usage cannot be saved', async () => {
    const db = {
      insertInto: () => {
        throw new Error('database is down');
      },
    };
    await expect(
      new AskAiUsageService(db as any).record('w1', 'claude-cli', usageOf(1)),
    ).resolves.toBeUndefined();
  });
});

describe('AskAiController', () => {
  it.each(['admin', 'member'])('refuses the %s role', async (role) => {
    const ask = jest.fn();
    const settings = {
      getSettings: jest.fn(),
      update: jest.fn(),
      removeKey: jest.fn(),
    };
    const usage = { getSummary: jest.fn() };
    const controller = new AskAiController(
      { ask } as any,
      settings as any,
      usage as any,
    );
    await expect(
      controller.ask({ question: 'q' }, { ...user, role }),
    ).rejects.toThrow(ForbiddenException);
    expect(ask).not.toHaveBeenCalled();

    await expect(controller.getSettings({ ...user, role })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      controller.updateSettings({ provider: 'claude-cli' }, { ...user, role }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      controller.removeKey({ provider: 'gemini-api' }, { ...user, role }),
    ).rejects.toThrow(ForbiddenException);
    await expect(controller.getUsage({}, { ...user, role })).rejects.toThrow(
      ForbiddenException,
    );
    expect(settings.removeKey).not.toHaveBeenCalled();
    expect(usage.getSummary).not.toHaveBeenCalled();
    expect(settings.getSettings).not.toHaveBeenCalled();
    expect(settings.update).not.toHaveBeenCalled();
  });
});

describe('StudyAiClient', () => {
  let fetchMock: jest.SpyInstance;
  const client = (url?: string) =>
    new StudyAiClient({ getStudyAiUrl: () => url } as any);

  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());

  it('calls study-ai', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ queries: ['cap'], usage: usageResponse }),
    );
    await expect(
      client('http://ai:8100/').getQueries('q', [], connection),
    ).resolves.toEqual({ queries: ['cap'], usage: usageOf(0.5) });
    expect(fetchMock.mock.calls[0][0]).toBe('http://ai:8100/v1/queries');
  });

  it('replaces half an emoji', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ queries: [], usage: usageResponse }),
    );
    await client('http://ai').getQueries('ok 😀 \ud83d', [], connection);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).question).toBe(
      'ok 😀 \ufffd',
    );
  });

  it('sends the key in a header and never in the body', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ queries: [], usage: usageResponse }),
    );
    await client('http://ai').getQueries('q', [], {
      provider: 'anthropic-api',
      model: 'claude-opus-5-6',
      apiKey: 'test-key',
    });
    const { headers, body } = fetchMock.mock.calls[0][1];
    expect(headers).toMatchObject({
      'X-AI-Provider': 'anthropic-api',
      'X-AI-Model': 'claude-opus-5-6',
      'X-AI-Key': 'test-key',
    });
    expect(body).not.toContain('test-key');
  });

  it('accepts the empty reply of a check', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(
      client('http://ai').check(connection),
    ).resolves.toBeUndefined();
  });

  it('asks for an update when study-ai sends no usage', async () => {
    fetchMock.mockResolvedValue(Response.json({ queries: [] }));
    await expect(
      client('http://ai').getQueries('q', [], connection),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('reports a missing URL', async () => {
    await expect(
      client().getQueries('q', [], connection),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Ask AI is not configured',
    });
  });

  it.each([
    [429, 'Limit reached', 429, 'Limit reached'],
    [422, 'Bad field', 502, 'The AI service could not answer'],
  ])('maps status %i', async (status, detail, expected, message) => {
    fetchMock.mockResolvedValue(Response.json({ detail }, { status }));
    await expect(
      client('http://ai').getQueries('q', [], connection),
    ).rejects.toMatchObject({
      status: expected,
      message,
    });
  });

  it('reports that study-ai is not running', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(
      client('http://ai').getQueries('q', [], connection),
    ).rejects.toMatchObject({
      status: 503,
      message: 'The AI service is not running',
    });
  });
});
