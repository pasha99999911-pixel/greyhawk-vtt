import type { FastifyPluginAsync } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { canViewItem, type MapMarker, type MapRegion, type MapRoute, type MapStateDto } from '@greyhawk/shared';
import { db } from '../db/index.js';
import { mapStateStore } from '../db/schema.js';
import { requireDm } from '../plugins/auth-guard.js';

const PatchMapSchema = z.object({
  milesPerHex30: z.number().int().min(1).max(500).optional(),
  partyPos: z.record(z.unknown()).optional(),
  markers: z.array(z.record(z.unknown())).optional(),
  routes: z.array(z.record(z.unknown())).optional(),
  regions: z.array(z.record(z.unknown())).optional()
});

async function ensureMapRow() {
  const [existing] = await db.select().from(mapStateStore).where(eq(mapStateStore.id, 'greyhawk')).limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(mapStateStore)
    .values({
      id: 'greyhawk',
      milesPerHex30: 30,
      partyPos: {
        x: 22000,
        y: 17000,
        visible: true,
        label: 'Отряд героев',
        iconId: 'chess-knight',
        color: '#f59e0b'
      },
      markers: [],
      routes: [],
      regions: []
    })
    .returning();
  return created;
}

function stripDmNotes<T extends Record<string, unknown>>(obj: T): T {
  const copy: Record<string, unknown> = { ...obj };
  delete copy.dmNotes;
  delete copy.dm_notes;
  return copy as T;
}

function toMapDto(
  row: typeof mapStateStore.$inferSelect,
  viewer: Parameters<typeof canViewItem>[1],
  isDm: boolean
): MapStateDto {
  const rawMarkers = Array.isArray(row.markers) ? (row.markers as MapMarker[]) : [];
  const rawRoutes = Array.isArray(row.routes) ? (row.routes as MapRoute[]) : [];
  const rawRegions = Array.isArray(row.regions) ? (row.regions as MapRegion[]) : [];
  const rawPartyPos = (row.partyPos && typeof row.partyPos === 'object' ? row.partyPos : {}) as Record<string, unknown>;

  if (isDm) {
    return {
      id: row.id,
      milesPerHex30: row.milesPerHex30,
      partyPos: rawPartyPos,
      markers: rawMarkers,
      routes: rawRoutes,
      regions: rawRegions,
      updatedAt: row.updatedAt.toISOString()
    };
  }

  const markers = rawMarkers
    .filter((m) => m && m.dmOnly !== true && canViewItem(m, viewer, false))
    .map((m) => stripDmNotes(m));

  const routes = rawRoutes
    .filter((r) => r && r.dmOnly !== true && canViewItem(r, viewer, false))
    .map((r) => stripDmNotes(r));

  const regions = rawRegions
    .filter((reg) => reg && reg.dmOnly !== true && canViewItem(reg, viewer, false))
    .map((reg) => stripDmNotes(reg));

  const partyPos = rawPartyPos.visible === false ? { visible: false } : stripDmNotes(rawPartyPos);

  return {
    id: row.id,
    milesPerHex30: row.milesPerHex30,
    partyPos,
    markers,
    routes,
    regions,
    updatedAt: row.updatedAt.toISOString()
  };
}

export const mapRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/map', async (request) => {
    const row = await ensureMapRow();
    return {
      map: toMapDto(row, request.auth.account, request.auth.isDm)
    };
  });

  fastify.patch('/api/map', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const parsed = PatchMapSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные карты' });
    }

    const prev = await ensureMapRow();
    const body = parsed.data;
    const [updated] = await db
      .update(mapStateStore)
      .set({
        milesPerHex30: body.milesPerHex30 ?? prev.milesPerHex30,
        partyPos: body.partyPos ?? prev.partyPos,
        markers: body.markers ?? prev.markers,
        routes: body.routes ?? prev.routes,
        regions: body.regions ?? prev.regions,
        updatedAt: new Date()
      })
      .where(eq(mapStateStore.id, 'greyhawk'))
      .returning();

    fastify.realtime?.emitPublic('map:updated', { updatedAt: updated.updatedAt.toISOString() });
    return {
      ok: true,
      map: toMapDto(updated, request.auth.account, true)
    };
  });
};
