import { env } from './config/env.js';
import { createApp } from './app.js';
import { initMessageStore } from './store/messageStore.js';

async function bootstrap() {
  await initMessageStore();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[SERVER] SECRET BOX API listening on http://localhost:${env.port} (${env.nodeEnv})`);
    console.log(`[AUTH] Organizer username: "${env.adminUsername}" (set ADMIN_USERNAME / ADMIN_PASSWORD to customize)`);
  });

  const shutdown = async (signal) => {
    console.log(`[SERVER] Received ${signal}. Shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[BOOTSTRAP ERROR]', err);
  process.exit(1);
});
