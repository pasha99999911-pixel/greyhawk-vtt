import type { FastifyPluginAsync } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { canViewItem, type WorldStateDto } from '@greyhawk/shared';
import { db } from '../db/index.js';
import { worldSettings } from '../db/schema.js';
import { requireAuthenticated, requireDm } from '../plugins/auth-guard.js';

const DEFAULT_INITIAL_MINUTE = (591 * 364 + 98) * 1440 + 9 * 60;

const DEFAULT_WEATHER_REGIONS: Record<string, Record<string, unknown>> = {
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
  },
  desert: {
    id: 'desert',
    name: 'Пустыня',
    summerMeanTemp: 39,
    winterMeanTemp: 12,
    diurnalAmp: 14,
    tempSigma: 3.0,
    precipBias: -0.35,
    windBaseMs: 6.0,
    windBiasDeg: 180
  },
  northern: {
    id: 'northern',
    name: 'Северный',
    summerMeanTemp: 11,
    winterMeanTemp: -19,
    diurnalAmp: 5.0,
    tempSigma: 3.5,
    precipBias: 0.12,
    windBaseMs: 7.5,
    windBiasDeg: 0
  },
  mountains: {
    id: 'mountains',
    name: 'Горы',
    summerMeanTemp: 13,
    winterMeanTemp: -14,
    diurnalAmp: 9.5,
    tempSigma: 3.8,
    precipBias: 0.18,
    windBaseMs: 8.5,
    windBiasDeg: 315
  },
  forest: {
    id: 'forest',
    name: 'Леса',
    summerMeanTemp: 21,
    winterMeanTemp: -5,
    diurnalAmp: 5.5,
    tempSigma: 2.2,
    precipBias: 0.08,
    windBaseMs: 2.5,
    windBiasDeg: 240
  },
  swamp: {
    id: 'swamp',
    name: 'Болота',
    summerMeanTemp: 24,
    winterMeanTemp: 0,
    diurnalAmp: 4.5,
    tempSigma: 2.0,
    precipBias: 0.28,
    windBaseMs: 2.8,
    windBiasDeg: 210
  }
};

const CalendarNoteCreateSchema = z.object({
  dayKey: z.string().trim().regex(/^\d{1,5}-\d{1,2}-\d{1,2}$/, 'Некорректный ключ даты'),
  title: z.string().trim().min(1, 'Укажите заголовок заметки').max(200),
  body: z.string().trim().max(4000).optional().default(''),
  access: z
    .object({
      mode: z.enum(['all', 'hidden', 'selected']),
      accounts: z.array(z.string()).default([])
    })
    .optional()
});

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
      weatherRegions: DEFAULT_WEATHER_REGIONS,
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

function resolveWeatherRegions(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_WEATHER_REGIONS };
  }
  const rec = raw as Record<string, unknown>;
  const keys = Object.keys(rec);
  // Upgrade legacy single-region databases that only had the default temperate key
  if (keys.length === 0 || (keys.length === 1 && keys[0] === 'temperate')) {
    return {
      ...DEFAULT_WEATHER_REGIONS,
      ...rec
    };
  }
  return rec;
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
    weatherRegions: resolveWeatherRegions(row.weatherRegions),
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

  fastify.post('/api/world/calendar-notes', async (request, reply) => {
    if (!requireAuthenticated(request, reply)) return;
    const parsed = CalendarNoteCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректная заметка' });
    }

    const prev = await ensureWorldRow();
    const rawNotes =
      prev.calendarNotes && typeof prev.calendarNotes === 'object' && !Array.isArray(prev.calendarNotes)
        ? { ...(prev.calendarNotes as Record<string, unknown>) }
        : {};
    const existingList = Array.isArray(rawNotes[parsed.data.dayKey])
      ? [...(rawNotes[parsed.data.dayKey] as unknown[])]
      : [];

    const isDm = request.auth.isDm;
    const acc = request.auth.account;
    const newNote = {
      id: `cn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: parsed.data.title,
      body: parsed.data.body,
      access: isDm ? (parsed.data.access ?? { mode: 'all', accounts: [] }) : { mode: 'all', accounts: [] },
      authorAccountId: isDm ? null : (acc?.id ?? null),
      authorName: isDm ? 'Мастер' : (acc?.displayName || acc?.username || 'Игрок'),
      createdAt: new Date().toISOString()
    };

    rawNotes[parsed.data.dayKey] = [newNote, ...existingList];

    const [updated] = await db
      .update(worldSettings)
      .set({ calendarNotes: rawNotes, updatedAt: new Date() })
      .where(eq(worldSettings.id, 'default'))
      .returning();

    fastify.realtime?.emitPublic('world:updated', { updatedAt: updated.updatedAt.toISOString() });
    return {
      ok: true,
      note: newNote,
      world: toWorldDto(updated, request.auth.account, isDm)
    };
  });

  fastify.delete('/api/world/calendar-notes/:dayKey/:noteId', async (request, reply) => {
    if (!requireAuthenticated(request, reply)) return;
    const { dayKey, noteId } = request.params as { dayKey: string; noteId: string };
    const prev = await ensureWorldRow();
    const rawNotes =
      prev.calendarNotes && typeof prev.calendarNotes === 'object' && !Array.isArray(prev.calendarNotes)
        ? { ...(prev.calendarNotes as Record<string, unknown>) }
        : {};
    const existingList = Array.isArray(rawNotes[dayKey]) ? [...(rawNotes[dayKey] as Record<string, unknown>[])] : [];
    const target = existingList.find((item) => item && typeof item === 'object' && item.id === noteId);
    if (!target) {
      return reply.code(404).send({ error: 'Заметка не найдена' });
    }

    const isDm = request.auth.isDm;
    const accId = request.auth.account?.id ?? null;
    if (!isDm && (!accId || target.authorAccountId !== accId)) {
      return reply.code(403).send({ error: 'Можно удалять только свои заметки' });
    }

    const nextList = existingList.filter((item) => !(item && typeof item === 'object' && item.id === noteId));
    if (nextList.length === 0) {
      delete rawNotes[dayKey];
    } else {
      rawNotes[dayKey] = nextList;
    }

    const [updated] = await db
      .update(worldSettings)
      .set({ calendarNotes: rawNotes, updatedAt: new Date() })
      .where(eq(worldSettings.id, 'default'))
      .returning();

    fastify.realtime?.emitPublic('world:updated', { updatedAt: updated.updatedAt.toISOString() });
    return {
      ok: true,
      world: toWorldDto(updated, request.auth.account, isDm)
    };
  });
};
