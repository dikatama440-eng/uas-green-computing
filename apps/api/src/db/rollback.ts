import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDb, db } from '../config/db.js';

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);
const isCompiled = currentFile.endsWith('.js');
const migrationsDir = path.resolve(currentDir, '..', '..', 'migrations');

async function runRollback(): Promise<void> {
  const [batchNo, rolledBack] = await db.migrate.rollback(
    {
      directory: migrationsDir,
      loadExtensions: [isCompiled ? '.js' : '.ts'],
    },
    true,
  );
  console.log(
    `Rollback selesai (batch ${batchNo}): ${rolledBack.length === 0 ? 'tidak ada' : rolledBack.join(', ')}`,
  );
}

runRollback()
  .then(() => closeDb())
  .catch(async (err: unknown) => {
    console.error('Rollback gagal:', err instanceof Error ? err.message : err);
    await closeDb();
    process.exit(1);
  });
