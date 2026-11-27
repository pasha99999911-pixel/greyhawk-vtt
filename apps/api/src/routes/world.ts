import type { FastifyPluginAsync } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { canViewItem, type WorldStateDto } from '@greyhawk/shared';
import { db } from '../db/index.js';
import { worldSettings } from '../db/schema.js';
import { requireDm } from '../plugins/auth-guard.js';

const DEFAULT_INITIAL_MINUTE = (591 * 364 + 98) * 1440 + 9 * 60;

const PatchWorldSchema = z.object({
  worldSeed: z.number().int().min(1).max(999999).optional(),
  currentMinute: z.number().int().optional(),
  extraSeconds: z.number().int().min(0).max(59).optional(),
  syncRoundTime: z.boolean().optional(),
  activeRegionId: z.string().trim().min(1).max(100).optional(),
  weatherRegions: z.record(z.unknown()).optional(),
  weatherOverrides: z.record(z.unknown()).optional(),
  calendarNotes: z.record(z.unknown()).optional(),
  customPhrases: z.array(z.string()).optional()
});

async function ensureWorldRow() {
  const [existing] = await db.select().from(worldSettings).where(eq(worldSettings.id, 'default')).limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(worldSettings)
    .values({
      id: 'default',
      worldSeed: 591,
      currentMinute: DEFAULT_INITIAL_MINUTE,
      extraSeconds: 0,
      syncRoundTime: true,
      activeRegionId: 'temperate',
      weatherRegions: {
        temperate: {
          id: 'temperate',
          name: 'Умеренный',
          summerMeanTemp: 23,
          winterMeanTemp: -4,
          diurnalAmp: 6.5,
          tempSigma: 2.6,
          precipBias: 0.0,
          windBaseMs: 4.5,
          windBiasDeg: 270
        }
      },
      weatherOverrides: {},
      calendarNotes: {},
      customPhrases: []
    })
    .returning();
  return created;
}

function sanitizeCalendarNotes(
  raw: unknown,
  viewer: Parameters<typeof canViewItem>[1],
  isDm: boolean
): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  if (isDm) return src;

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(src)) {
    if (Array.isArray(val)) {
      const filtered = val
        .filter((item) => {
          if (!item || typeof item !== 'object') return true;
          const obj = item as Record<string, unknown>;
          if (obj.dmOnly === true) return false;
          return canViewItem(obj, viewer, false);
        })
        .map((item) => {
          if (!item || typeof item !== 'object') return item;
          const copy = { ...(item as Record<string, unknown>) };
          delete copy.dmNotes;
          return copy;
        });
      if (filtered.length > 0) out[key] = filtered;
    } else if (val && typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      if (obj.dmOnly === true) continue;
      if (!canViewItem(obj, viewer, false)) continue;
      const copy = { ...obj };
      delete copy.dmNotes;
      out[key] = copy;
    } else {
      out[key] = val;
    }
  }
  return out;
}

function toWorldDto(
  row: typeof worldSettings.$inferSelect,
  viewer: Parameters<typeof canViewItem>[1],
  isDm: boolean
): WorldStateDto {
  return {
    id: row.id,
    worldSeed: row.worldSeed,
    currentMinute: row.currentMinute,
    extraSeconds: row.extraSeconds,
    syncRoundTime: row.syncRoundTime,
    activeRegionId: row.activeRegionId,
    weatherRegions: (row.weatherRegions && typeof row.weatherRegions === 'object' ? row.weatherRegions : {}) as Record<string, unknown>,
    weatherOverrides: (row.weatherOverrides && typeof row.weatherOverrides === 'object' ? row.weatherOverrides : {}) as Record<string, unknown>,
    calendarNotes: sanitizeCalendarNotes(row.calendarNotes, viewer, isDm),
    customPhrases: Array.isArray(row.customPhrases) ? row.customPhrases.map(String) : [],
    updatedAt: row.updatedAt.toISOString()
  };
}

export const worldRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/world', async (request) => {
    const row = await ensureWorldRow();
    return {
      world: toWorldDto(row, request.auth.account, request.auth.isDm)
    };
  });

  fastify.patch('/api/world', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const parsed = PatchWorldSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные настроек мира' });
    }

    const prev = await ensureWorldRow();
    const body = parsed.data;
    const [updated] = await db
      .update(worldSettings)
      .set({
        worldSeed: body.worldSeed ?? prev.worldSeed,
        currentMinute: body.currentMinute ?? prev.currentMinute,
        extraSeconds: body.extraSeconds ?? prev.extraSeconds,
        syncRoundTime: body.syncRoundTime ?? prev.syncRoundTime,
        activeRegionId: body.activeRegionId ?? prev.activeRegionId,
        weatherRegions: body.weatherRegions ?? prev.weatherRegions,
        weatherOverrides: body.weatherOverrides ?? prev.weatherOverrides,
        calendarNotes: body.calendarNotes ?? prev.calendarNotes,
        customPhrases: body.customPhrases ?? prev.customPhrases,
        updatedAt: new Date()
      })
      .where(eq(worldSettings.id, 'default'))
      .returning();

    fastify.realtime?.emitPublic('world:updated', { updatedAt: updated.updatedAt.toISOString() });
    return {
      ok: true,
      world: toWorldDto(updated, request.auth.account, true)
    };
  });
};
