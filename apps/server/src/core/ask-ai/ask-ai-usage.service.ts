import { Injectable, Logger } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { AiProvider, AiUsage } from './study-ai.client';

export type AskAiUsageRow = {
  provider: AiProvider;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  // calls to a model without a known price, which costUsd leaves out
  unpricedCalls: number;
};

@Injectable()
export class AskAiUsageService {
  private readonly logger = new Logger(AskAiUsageService.name);

  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  async record(
    workspaceId: string,
    provider: AiProvider,
    usage: AiUsage,
  ): Promise<void> {
    try {
      await this.db
        .insertInto('askAiUsage')
        .values({ workspaceId, provider, ...usage })
        .execute();
    } catch (err) {
      // the answer is already paid for, so it should still arrive
      this.logger.error({ err }, 'Could not save the Ask AI usage');
    }
  }

  async getSummary(
    workspaceId: string,
    since?: string,
  ): Promise<AskAiUsageRow[]> {
    const rows = await this.db
      .selectFrom('askAiUsage')
      .select(({ fn }) => [
        'provider',
        'model',
        fn.sum<number>('inputTokens').as('inputTokens'),
        fn.sum<number>('outputTokens').as('outputTokens'),
        fn.sum<number | null>('costUsd').as('costUsd'),
        fn.countAll<number>().as('calls'),
        fn.count<number>('costUsd').as('pricedCalls'),
      ])
      .where('workspaceId', '=', workspaceId)
      .$if(!!since, (qb) => qb.where('createdAt', '>=', new Date(since)))
      .groupBy(['provider', 'model'])
      .orderBy('costUsd', (ob) => ob.desc().nullsLast())
      .execute();
    return rows.map(({ calls, pricedCalls, costUsd, provider, ...row }) => ({
      ...row,
      provider: provider as AiProvider,
      costUsd: costUsd ?? 0,
      unpricedCalls: calls - pricedCalls,
    }));
  }
}
