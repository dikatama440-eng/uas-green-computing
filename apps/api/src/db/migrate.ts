import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDb, db } from '../config/db.js';
import { logger } from '../config/logger.js';

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);
const isCompiled = currentFile.endsWith('.js');
const migrationsDir = path.resolve(currentDir, '..', '..', 'migrations');

export async function runMigrations(): Promise<[number, string[]]> {
  return db.migrate.latest({
    directory: migrationsDir,
    loadExtensions: [isCompiled ? '.js' : '.ts'],
  });
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(currentFile);

if (isEntrypoint) {
  runMigrations()
    .then(([batchNo, applied]) => {
      console.log(
        `Migrasi selesai (batch ${batchNo}): ${applied.length === 0 ? 'sudah terbaru' : applied.join(', ')}`,
      );
      return closeDb();
    })
    .catch(async (err: unknown) => {
      logger.error({ err }, 'Migrasi database gagal');
      console.error('Migrasi gagal:', err instanceof Error ? err.message : err);
      await closeDb();
      process.exit(1);
    });
}
