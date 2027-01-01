import { Kysely, sql } from 'kysely';

// Separate from workspaces.settings, which is sent to every member
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('ask_ai_settings')
    .addColumn('workspace_id', 'uuid', (col) =>
      col.primaryKey().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('provider', 'varchar', (col) => col.notNull())
    .addColumn('model', 'varchar')
    .addColumn('encrypted_api_key', 'text')
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('ask_ai_settings').execute();
}
