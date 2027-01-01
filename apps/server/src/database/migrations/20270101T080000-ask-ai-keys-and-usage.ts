import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('ask_ai_keys')
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('provider', 'varchar', (col) => col.notNull())
    .addColumn('encrypted_api_key', 'text', (col) => col.notNull())
    .addPrimaryKeyConstraint('ask_ai_keys_pkey', ['workspace_id', 'provider'])
    .execute();

  // so far only Claude had a key
  await sql`
    insert into ask_ai_keys (workspace_id, provider, encrypted_api_key)
    select workspace_id, 'anthropic-api', encrypted_api_key
    from ask_ai_settings where encrypted_api_key is not null
  `.execute(db);
  await db.schema
    .alterTable('ask_ai_settings')
    .dropColumn('encrypted_api_key')
    .execute();

  await db.schema
    .createTable('ask_ai_usage')
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('provider', 'varchar', (col) => col.notNull())
    .addColumn('model', 'varchar', (col) => col.notNull())
    .addColumn('input_tokens', 'integer', (col) => col.notNull())
    .addColumn('cached_input_tokens', 'integer', (col) => col.notNull())
    .addColumn('output_tokens', 'integer', (col) => col.notNull())
    // not numeric, which the database client rounds down to whole numbers
    .addColumn('cost_usd', 'double precision')
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();
  await db.schema
    .createIndex('idx_ask_ai_usage_workspace_id_created_at')
    .on('ask_ai_usage')
    .columns(['workspace_id', 'created_at'])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('ask_ai_usage').execute();
  await db.schema
    .alterTable('ask_ai_settings')
    .addColumn('encrypted_api_key', 'text')
    .execute();
  await sql`
    update ask_ai_settings s set encrypted_api_key = k.encrypted_api_key
    from ask_ai_keys k
    where k.workspace_id = s.workspace_id and k.provider = 'anthropic-api'
  `.execute(db);
  await db.schema.dropTable('ask_ai_keys').execute();
}
