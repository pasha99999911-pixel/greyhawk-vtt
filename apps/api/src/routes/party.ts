import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { canViewItem, type DmNoteDto, type PartyStateDto } from '@greyhawk/shared';
import { db } from '../db/index.js';
import { dmNotesStore, partyStore } from '../db/schema.js';
import { requireDm } from '../plugins/auth-guard.js';

const PatchPartySchema = z.object({
  partyName: z.string().trim().min(1).max(160).optional(),
  coins: z.record(z.number()).optional(),
  inventory: z.array(z.record(z.unknown())).optional(),
  chronicle: z.array(z.record(z.unknown())).optional()
});

const CreateDmNoteSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().max(64).default('note'),
  status: z.string().trim().max(64).default('new'),
  title: z.string().trim().min(1).max(200),
  playerName: z.string().trim().max(120).default(''),
  body: z.string().default(''),
  dmResult: z.string().default(''),
  pinned: z.boolean().default(false)
});

const PatchDmNoteSchema = z.object({
  category: z.string().trim().max(64).optional(),
  status: z.string().trim().max(64).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  playerName: z.string().trim().max(120).optional(),
  body: z.string().optional(),
  dmResult: z.string().optional(),
  pinned: z.boolean().optional()
});

async function ensurePartyRow() {
  const [existing] = await db.select().from(partyStore).where(eq(partyStore.id, 'default')).limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(partyStore)
    .values({
      id: 'default',
      partyName: 'Отряд Серого Ястреба',
      coins: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
      inventory: [],
      chronicle: []
    })
    .returning();
  return created;
}

function sanitizeArrayForViewer(
  raw: unknown,
  viewer: Parameters<typeof canViewItem>[1],
  isDm: boolean
): unknown[] {
  const list = Array.isArray(raw) ? raw : [];
  if (isDm) return list;

  return list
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
      delete copy.dm_notes;
      return copy;
    });
}

function toPartyDto(
  row: typeof partyStore.$inferSelect,
  viewer: Parameters<typeof canViewItem>[1],
  isDm: boolean
): PartyStateDto {
  return {
    id: row.id,
    partyName: row.partyName,
    coins: (row.coins && typeof row.coins === 'object' ? row.coins : { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }) as Record<string, number>,
    inventory: sanitizeArrayForViewer(row.inventory, viewer, isDm),
    chronicle: sanitizeArrayForViewer(row.chronicle, viewer, isDm),
    updatedAt: row.updatedAt.toISOString()
  };
}

function toDmNoteDto(row: typeof dmNotesStore.$inferSelect): DmNoteDto {
  return {
    id: row.id,
    category: row.category,
    status: row.status,
    title: row.title,
    playerName: row.playerName,
    body: row.body,
    dmResult: row.dmResult,
    pinned: row.pinned,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export const partyRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/party', async (request) => {
    const row = await ensurePartyRow();
    return {
      party: toPartyDto(row, request.auth.account, request.auth.isDm)
    };
  });

  fastify.patch('/api/party', async (request, reply) => {
    const isDm = request.auth.isDm;
    const canEditInventory = Boolean(request.auth.account?.permissions?.capabilities?.editPartyInventory);

    if (!isDm && !canEditInventory) {
      return reply.code(403).send({ error: 'Недостаточно прав для редактирования портала партии' });
    }

    const parsed = PatchPartySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные партии' });
    }

    const prev = await ensurePartyRow();
    const body = parsed.data;

    if (!isDm) {
      if (body.partyName !== undefined || body.chronicle !== undefined) {
        return reply.code(403).send({ error: 'Игрок может редактировать только инвентарь и казну партии' });
      }
      // Preserve DM-hidden inventory items that the player could not see
      const prevInv = Array.isArray(prev.inventory) ? (prev.inventory as Array<Record<string, unknown>>) : [];
      const hiddenPrevItems = prevInv.filter(
        (item) => item && typeof item === 'object' && (item.dmOnly === true || !canViewItem(item, request.auth.account, false))
      );
      const nextVisibleInv = body.inventory !== undefined
        ? body.inventory.map((item) => {
            const copy = { ...item };
            delete copy.dmNotes;
            delete copy.dm_notes;
            delete copy.dmOnly;
            return copy;
          })
        : prevInv.filter(
            (item) => item && typeof item === 'object' && item.dmOnly !== true && canViewItem(item, request.auth.account, false)
          );

      const [updated] = await db
        .update(partyStore)
        .set({
          coins: body.coins ?? prev.coins,
          inventory: [...nextVisibleInv, ...hiddenPrevItems],
          updatedAt: new Date()
        })
        .where(eq(partyStore.id, 'default'))
        .returning();

      fastify.realtime?.emitPublic('party:updated', { updatedAt: updated.updatedAt.toISOString() });
      return { ok: true, party: toPartyDto(updated, request.auth.account, false) };
    }

    const [updated] = await db
      .update(partyStore)
      .set({
        partyName: body.partyName ?? prev.partyName,
        coins: body.coins ?? prev.coins,
        inventory: body.inventory ?? prev.inventory,
        chronicle: body.chronicle ?? prev.chronicle,
        updatedAt: new Date()
      })
      .where(eq(partyStore.id, 'default'))
      .returning();

    fastify.realtime?.emitPublic('party:updated', { updatedAt: updated.updatedAt.toISOString() });
    return { ok: true, party: toPartyDto(updated, request.auth.account, true) };
  });

  // ---------------- DM NOTES (STRICTLY DM ONLY) ----------------
  fastify.get('/api/dm-notes', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const rows = await db
      .select()
      .from(dmNotesStore)
      .orderBy(desc(dmNotesStore.pinned), desc(dmNotesStore.updatedAt));
    return { notes: rows.map(toDmNoteDto) };
  });

  fastify.post('/api/dm-notes', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const parsed = CreateDmNoteSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные заметки' });
    }

    const body = parsed.data;
    const id = body.id || `dmn_${Date.now()}_${randomBytes(3).toString('hex')}`;
    const [created] = await db
      .insert(dmNotesStore)
      .values({
        id,
        category: body.category,
        status: body.status,
        title: body.title,
        playerName: body.playerName,
        body: body.body,
        dmResult: body.dmResult,
        pinned: body.pinned
      })
      .returning();

    fastify.realtime?.emitDm('dm-notes:updated', { id: created.id, updatedAt: created.updatedAt.toISOString() });
    return reply.code(201).send({ ok: true, note: toDmNoteDto(created) });
  });

  fastify.patch('/api/dm-notes/:id', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { id } = request.params as { id: string };
    const parsed = PatchDmNoteSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные обновления' });
    }

    const [prev] = await db.select().from(dmNotesStore).where(eq(dmNotesStore.id, id)).limit(1);
    if (!prev) {
      return reply.code(404).send({ error: 'Заметка Мастера не найдена' });
    }

    const body = parsed.data;
    const [updated] = await db
      .update(dmNotesStore)
      .set({
        category: body.category ?? prev.category,
        status: body.status ?? prev.status,
        title: body.title ?? prev.title,
        playerName: body.playerName ?? prev.playerName,
        body: body.body ?? prev.body,
        dmResult: body.dmResult ?? prev.dmResult,
        pinned: body.pinned ?? prev.pinned,
        updatedAt: new Date()
      })
      .where(eq(dmNotesStore.id, id))
      .returning();

    fastify.realtime?.emitDm('dm-notes:updated', { id: updated.id, updatedAt: updated.updatedAt.toISOString() });
    return { ok: true, note: toDmNoteDto(updated) };
  });

  fastify.delete('/api/dm-notes/:id', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { id } = request.params as { id: string };
    const deleted = await db.delete(dmNotesStore).where(eq(dmNotesStore.id, id)).returning({ id: dmNotesStore.id });
    if (deleted.length === 0) {
      return reply.code(404).send({ error: 'Заметка Мастера не найдена' });
    }

    fastify.realtime?.emitDm('dm-notes:updated', { id, deleted: true });
    return { ok: true, id };
  });
};
