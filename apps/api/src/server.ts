import { closeDb, checkDatabaseHealth } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { createApp } from './app.js';

async function startServer(): Promise<void> {
  await checkDatabaseHealth();
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, webOrigin: env.WEB_ORIGIN },
      'SolarSmart API siap menerima koneksi',
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Menerima sinyal shutdown, menutup server...');

    const forceTimer = setTimeout(() => {
      logger.error('Shutdown timeout terlampaui, keluar paksa');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close(async (err) => {
      if (err) {
        logger.error({ errorName: err.name }, 'Gagal menutup HTTP server');
      }
      try {
        await closeDb();
        logger.info('Koneksi database ditutup');
        process.exit(err ? 1 : 0);
      } catch (dbErr) {
        logger.error(
          { errorName: dbErr instanceof Error ? dbErr.name : 'UnknownError' },
          'Gagal menutup koneksi database',
        );
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err: unknown) => {
  logger.error(
    {
      errorName: err instanceof Error ? err.name : 'UnknownError',
      errorMessage: err instanceof Error ? err.message : String(err),
    },
    'Gagal menjalankan SolarSmart API',
  );
  process.exit(1);
});
