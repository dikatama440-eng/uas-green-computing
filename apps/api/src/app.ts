import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmetImport from 'helmet';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFound.js';
import { originCheck } from './middleware/originCheck.js';
import { createAiRouter } from './routes/ai.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createConsumptionRouter } from './routes/consumption.routes.js';
import { createDashboardRouter } from './routes/dashboard.routes.js';
import { createForecastRouter } from './routes/forecast.routes.js';
import { createGreenRouter } from './routes/green.routes.js';
import { healthRouter } from './routes/health.routes.js';
import { createInstallationRouter } from './routes/installation.routes.js';
import { createReportRouter } from './routes/report.routes.js';
import { createWeatherRouter } from './routes/weather.routes.js';

const helmet = helmetImport as unknown as typeof import('helmet').default;

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxyValue);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.text({ type: 'text/csv', limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  app.use((req, res, next) => {
    const start = performance.now();
    res.on('finish', () => {
      logger.info(
        {
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          durationMs: Math.round(performance.now() - start),
        },
        'HTTP request completed',
      );
    });
    next();
  });

  app.use('/api', originCheck);
  app.use('/api/health', healthRouter);
  app.use('/api/auth', createAuthRouter());
  app.use('/api/installation', createInstallationRouter());
  app.use('/api/weather', createWeatherRouter());
  app.use('/api/consumptions', createConsumptionRouter());
  app.use('/api/dashboard', createDashboardRouter());
  app.use('/api/forecast', createForecastRouter());
  app.use('/api/ai', createAiRouter());
  app.use('/api/reports', createReportRouter());
  app.use('/api/green', createGreenRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
export default createApp();