import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { env } from './env.js';
import { registerAuthGuard } from './plugins/auth-guard.js';
import { registerRealtime } from './plugins/realtime.js';
import { authRoutes } from './routes/auth.js';
import { accountsRoutes } from './routes/accounts.js';
import { compendiumRoutes } from './routes/compendium.js';
import { worldRoutes } from './routes/world.js';
import { mapRoutes } from './routes/map.js';
import { loreRoutes } from './routes/lore.js';
import { partyRoutes } from './routes/party.js';
import { uploadsRoutes } from './routes/uploads.js';
import { sheetsRoutes } from './routes/sheets.js';
import { combatRoutes } from './routes/combat.js';

export async function buildServer() {
  const fastify = Fastify({ logger: process.env.NODE_ENV !== 'test' });

  await fastify.register(cors, {
    origin: env.CLIENT_ORIGIN,
    credentials: true
  });
  await fastify.register(cookie, {
    secret: env.COOKIE_SECRET
  });
  await fastify.register(multipart, {
    limits: {
      fileSize: 15 * 1024 * 1024,
      files: 1
    }
  });

  const uploadDir = resolve(env.UPLOAD_DIR);
  mkdirSync(uploadDir, { recursive: true });
  await fastify.register(fastifyStatic, {
    root: uploadDir,
    prefix: '/uploads/',
    decorateReply: false
  });

  registerAuthGuard(fastify);
  registerRealtime(fastify);

  fastify.get('/api/health', async () => ({ ok: true }));

  await fastify.register(authRoutes);
  await fastify.register(accountsRoutes);
  await fastify.register(compendiumRoutes);
  await fastify.register(worldRoutes);
  await fastify.register(mapRoutes);
  await fastify.register(loreRoutes);
  await fastify.register(partyRoutes);
  await fastify.register(uploadsRoutes);
  await fastify.register(sheetsRoutes);
  await fastify.register(combatRoutes);

  return fastify;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  const app = await buildServer();
  await app.listen({ port: env.API_PORT, host: '0.0.0.0' });
}
