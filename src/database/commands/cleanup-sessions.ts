import { DataSource } from 'typeorm';
import { databaseOptions } from '../data-source';
import { PostgresSessionsRepository } from '../../modules/auth/postgres-sessions.repository';

async function main() {
  const db = new DataSource(databaseOptions(process.env.DATABASE_URL ?? ''));
  try {
    await db.initialize();
    const count = await new PostgresSessionsRepository(db).deleteExpired(
      new Date(),
    );
    process.stdout.write(`Expired sessions removed: ${count}\n`);
  } finally {
    if (db.isInitialized) await db.destroy();
  }
}
void main().catch(() => {
  process.stderr.write(
    'Session cleanup failed; check database configuration and migrations.\n',
  );
  process.exitCode = 1;
});
