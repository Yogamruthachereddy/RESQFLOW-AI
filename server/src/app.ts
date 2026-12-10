import cors from 'cors';
import express from 'express';
import * as helmetModule from 'helmet';
const helmet = helmetModule.default as unknown as (
  options: { contentSecurityPolicy: false }
) => express.RequestHandler;
import { env } from './config/env.js';
import { seedOperationBlueHorizon } from './db/seed.js';
import { apiRateLimiter } from './middleware/auth.js';
import { agentsRouter } from './routes/agents.js';
import { allocationsRouter } from './routes/allocations.js';
import { analyticsRouter } from './routes/analytics.js';
import { authRouter } from './routes/auth.js';
import { dashboardRouter } from './routes/dashboard.js';
import { disastersRouter } from './routes/disasters.js';
import { fleetRouter } from './routes/fleet.js';
import { inventoryRouter } from './routes/inventory.js';
import { organisationsRouter } from './routes/organisations.js';
import { requestsRouter } from './routes/requests.js';
import { routesRouter } from './routes/routes.js';
import { simulationsRouter } from './routes/simulations.js';
import { syncRouter } from './routes/sync.js';

export function createApp(options?: { skipAutoSeed?: boolean }) {
  if (!options?.skipAutoSeed) {
    seedOperationBlueHorizon(false);
  }

  const app = express();
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: [env.clientOrigin, 'http://localhost:5173', 'http://127.0.0.1:5173'],
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', apiRateLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'operational',
      service: 'RESQFLOW AI Command Backend',
      dbProvider: env.dbProvider,
      llmProvider: env.llmProvider,
      weatherProvider: env.weatherProvider,
      routingProvider: env.routingProvider,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/disasters', disastersRouter);
  app.use('/api/requests', requestsRouter);
  app.use('/api/inventory', inventoryRouter);
  app.use('/api/allocations', allocationsRouter);
  app.use('/api/fleet', fleetRouter);
  app.use('/api/routes', routesRouter);
  app.use('/api/agents', agentsRouter);
  app.use('/api/simulations', simulationsRouter);
  app.use('/api/organisations', organisationsRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/sync', syncRouter);

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Internal server error' });
  });

  return app;
}
