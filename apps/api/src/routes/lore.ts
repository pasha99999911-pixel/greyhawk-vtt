import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  AccessRuleSchema,
  canViewItem,
  normalizeAccess,
  type LoreEntryDto,
  type LoreFolderDto
} from '@greyhawk/shared';
import { db } from '../db/index.js';
import { loreEntries, loreFolders } from '../db/schema.js';
import { requireDm } from '../plugins/auth-guard.js';

const LoreQuerySchema = z.object({
  kind: z.enum(['deity', 'location', 'character', 'lore']).optional()
});

const CreateFolderSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  kind: z.enum(['locations', 'characters', 'lore']),
  parentId: z.string().trim().nullable().optional(),
  name: z.string().trim().min(1).max(160),
  note: z.string().max(2000).default(''),
  access: AccessRuleSchema.optional()
});

const PatchFolderSchema = z.object({
  kind: z.enum(['locations', 'characters', 'lore']).optional(),
  parentId: z.string().trim().nullable().optional(),
  name: z.string().trim().min(1).max(160).optional(),
  note: z.string().max(2000).optional(),
  access: AccessRuleSchema.optional()
});

const CreateEntrySchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  kind: z.enum(['deity', 'location', 'character', 'lore']),
  folderId: z.string().trim().nullable().optional(),
  name: z.string().trim().min(1).max(200),
  subtitle: z.string().max(300).default(''),
  pinned: z.boolean().default(false),
  description: z.string().default(''),
  dmNotes: z.string().default(''),
  access: AccessRuleSchema.optional(),
  meta: z.record(z.unknown()).default({})
});

const PatchEntrySchema = z.object({
  kind: z.enum(['deity', 'location', 'character', 'lore']).optional(),
  folderId: z.string().trim().nullable().optional(),
  name: z.string().trim().min(1).max(200).optional(),
  subtitle: z.string().max(300).optional(),
  pinned: z.boolean().optional(),
  description: z.string().optional(),
  dmNotes: z.string().optional(),
  access: AccessRuleSchema.optional(),
  meta: z.record(z.unknown()).optional()
});

const TharizdunToggleSchema = z.object({
  visibleToPlayers: z.boolean()
});

function makeLoreId(prefix: string): string {
  return `${prefix}_${Date.now()}_${randomBytes(3).toString('hex')}`;
}

function sanitizeMetaForPlayer(
  rawMeta: unknown,
  viewer: Parameters<typeof canViewItem>[1]
): Record<string, unknown> {
  const src = rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)
    ? ({ ...(rawMeta as Record<string, unknown>) })
    : {};

  delete src.dmNotes;
  delete src.dm_notes;

  if (Array.isArray(src.shopItems)) {
    src.shopItems = src.shopItems
      .filter((item) => {
        if (!item || typeof item !== 'object') return false;
        const obj = item as Record<string, unknown>;
        if (obj.dmOnly === true || obj.secret === true) return false;
        return canViewItem(obj, viewer, false);
      })
      .map((item) => {
        const copy = { ...(item as Record<string, unknown>) };
        delete copy.dmNotes;
        delete copy.dm_notes;
        return copy;
      });
  }

  return src;
}

function toFolderDto(row: typeof loreFolders.$inferSelect): LoreFolderDto {
  return {
    id: row.id,
    kind: row.kind,
    parentId: row.parentId ?? null,
    name: row.name,
    note: row.note,
    access: normalizeAccess(row.access),
    updatedAt: row.updatedAt.toISOString()
  };
}

function toEntryDto(
  row: typeof loreEntries.$inferSelect,
  viewer: Parameters<typeof canViewItem>[1],
  isDm: boolean
): LoreEntryDto {
  const base: LoreEntryDto = {
    id: row.id,
    kind: row.kind,
    folderId: row.folderId ?? null,
    name: row.name,
    subtitle: row.subtitle,
    pinned: row.pinned,
    description: row.description,
    access: normalizeAccess(row.access),
    meta: isDm
      ? ((row.meta && typeof row.meta === 'object' ? row.meta : {}) as Record<string, unknown>)
      : sanitizeMetaForPlayer(row.meta, viewer),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };

  if (isDm) {
    base.dmNotes = row.dmNotes;
  }

  return base;
}

function buildVisibleFolderSet(
  allFolders: Array<typeof loreFolders.$inferSelect>,
  viewer: Parameters<typeof canViewItem>[1],
  isDm: boolean
): Set<string> {
  if (isDm) return new Set(allFolders.map((f) => f.id));

  const byId = new Map(allFolders.map((f) => [f.id, f]));
  const memo = new Map<string, boolean>();

  const isVisible = (id: string, visiting = new Set<string>()): boolean => {
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) return false;
    const folder = byId.get(id);
    if (!folder) return true;
    if (!canViewItem({ access: folder.access }, viewer, false)) {
      memo.set(id, false);
      return false;
    }
    if (folder.parentId && byId.has(folder.parentId)) {
      visiting.add(id);
      const parentOk = isVisible(folder.parentId, visiting);
      memo.set(id, parentOk);
      return parentOk;
    }
    memo.set(id, true);
    return true;
  };

  const visible = new Set<string>();
  for (const f of allFolders) {
    if (isVisible(f.id)) visible.add(f.id);
  }
  return visible;
}

function isEntryVisible(
  entry: typeof loreEntries.$inferSelect,
  visibleFolders: Set<string>,
  allFolderIds: Set<string>,
  viewer: Parameters<typeof canViewItem>[1],
  isDm: boolean
): boolean {
  if (isDm) return true;
  if (!canViewItem({ access: entry.access }, viewer, false)) return false;
  const meta = (entry.meta && typeof entry.meta === 'object' ? entry.meta : {}) as Record<string, unknown>;
  if (meta.tharizdunVisibleToPlayers === false || meta.dmOnly === true) return false;
  if (entry.folderId && allFolderIds.has(entry.folderId) && !visibleFolders.has(entry.folderId)) {
    return false;
  }
  return true;
}

export const loreRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/lore', async (request, reply) => {
    const parsed = LoreQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Некорректные параметры запроса lore' });
    }

    const [allFolders, allEntries] = await Promise.all([
      db.select().from(loreFolders).orderBy(asc(loreFolders.name)),
      parsed.data.kind
        ? db
            .select()
            .from(loreEntries)
            .where(eq(loreEntries.kind, parsed.data.kind))
            .orderBy(desc(loreEntries.pinned), asc(loreEntries.name))
        : db.select().from(loreEntries).orderBy(desc(loreEntries.pinned), asc(loreEntries.name))
    ]);

    const allFolderIds = new Set(allFolders.map((f) => f.id));
    const visibleFolderIds = buildVisibleFolderSet(allFolders, request.auth.account, request.auth.isDm);

    const folders = allFolders
      .filter((f) => visibleFolderIds.has(f.id))
      .map(toFolderDto);

    const entries = allEntries
      .filter((e) => isEntryVisible(e, visibleFolderIds, allFolderIds, request.auth.account, request.auth.isDm))
      .map((e) => toEntryDto(e, request.auth.account, request.auth.isDm));

    return { folders, entries };
  });

  fastify.get('/api/lore/entries/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const [entry] = await db.select().from(loreEntries).where(eq(loreEntries.id, id)).limit(1);
    if (!entry) {
      return reply.code(404).send({ error: 'Запись лора не найдена' });
    }

    const allFolders = await db.select().from(loreFolders);
    const allFolderIds = new Set(allFolders.map((f) => f.id));
    const visibleFolderIds = buildVisibleFolderSet(allFolders, request.auth.account, request.auth.isDm);

    if (!isEntryVisible(entry, visibleFolderIds, allFolderIds, request.auth.account, request.auth.isDm)) {
      return reply.code(404).send({ error: 'Запись лора не найдена' });
    }

    return { entry: toEntryDto(entry, request.auth.account, request.auth.isDm) };
  });

  // ---------------- FOLDERS CRUD (DM ONLY) ----------------
  fastify.post('/api/lore/folders', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const parsed = CreateFolderSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные папки' });
    }

    const body = parsed.data;
    const id = body.id || makeLoreId('lf');
    const [created] = await db
      .insert(loreFolders)
      .values({
        id,
        kind: body.kind,
        parentId: body.parentId ?? null,
        name: body.name,
        note: body.note,
        access: normalizeAccess(body.access)
      })
      .returning();

    fastify.realtime?.emitPublic('lore:updated', { updatedAt: created.updatedAt.toISOString() });
    return reply.code(201).send({ ok: true, folder: toFolderDto(created) });
  });

  fastify.patch('/api/lore/folders/:id', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { id } = request.params as { id: string };
    const parsed = PatchFolderSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные папки' });
    }

    const [prev] = await db.select().from(loreFolders).where(eq(loreFolders.id, id)).limit(1);
    if (!prev) {
      return reply.code(404).send({ error: 'Папка не найдена' });
    }

    const body = parsed.data;
    if (body.parentId === id) {
      return reply.code(400).send({ error: 'Папка не может быть родителем самой себя' });
    }

    const [updated] = await db
      .update(loreFolders)
      .set({
        kind: body.kind ?? prev.kind,
        parentId: body.parentId !== undefined ? body.parentId : prev.parentId,
        name: body.name ?? prev.name,
        note: body.note ?? prev.note,
        access: body.access !== undefined ? normalizeAccess(body.access) : prev.access,
        updatedAt: new Date()
      })
      .where(eq(loreFolders.id, id))
      .returning();

    fastify.realtime?.emitPublic('lore:updated', { updatedAt: updated.updatedAt.toISOString() });
    return { ok: true, folder: toFolderDto(updated) };
  });

  fastify.delete('/api/lore/folders/:id', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { id } = request.params as { id: string };
    const deleted = await db.delete(loreFolders).where(eq(loreFolders.id, id)).returning({ id: loreFolders.id });
    if (deleted.length === 0) {
      return reply.code(404).send({ error: 'Папка не найдена' });
    }

    await db.update(loreEntries).set({ folderId: null, updatedAt: new Date() }).where(eq(loreEntries.folderId, id));
    await db.update(loreFolders).set({ parentId: null, updatedAt: new Date() }).where(eq(loreFolders.parentId, id));

    fastify.realtime?.emitPublic('lore:updated', { updatedAt: new Date().toISOString() });
    return { ok: true, id };
  });

  // ---------------- ENTRIES CRUD (DM ONLY) ----------------
  fastify.post('/api/lore/entries', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const parsed = CreateEntrySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные записи лора' });
    }

    const body = parsed.data;
    const id = body.id || makeLoreId('le');
    const [created] = await db
      .insert(loreEntries)
      .values({
        id,
        kind: body.kind,
        folderId: body.folderId ?? null,
        name: body.name,
        subtitle: body.subtitle,
        pinned: body.pinned,
        description: body.description,
        dmNotes: body.dmNotes,
        access: normalizeAccess(body.access),
        meta: body.meta
      })
      .returning();

    fastify.realtime?.emitPublic('lore:updated', { updatedAt: created.updatedAt.toISOString() });
    return reply.code(201).send({ ok: true, entry: toEntryDto(created, request.auth.account, true) });
  });

  fastify.patch('/api/lore/entries/:id', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { id } = request.params as { id: string };
    const parsed = PatchEntrySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные обновления' });
    }

    const [prev] = await db.select().from(loreEntries).where(eq(loreEntries.id, id)).limit(1);
    if (!prev) {
      return reply.code(404).send({ error: 'Запись лора не найдена' });
    }

    const body = parsed.data;
    const prevMeta = (prev.meta && typeof prev.meta === 'object' ? prev.meta : {}) as Record<string, unknown>;
    const [updated] = await db
      .update(loreEntries)
      .set({
        kind: body.kind ?? prev.kind,
        folderId: body.folderId !== undefined ? body.folderId : prev.folderId,
        name: body.name ?? prev.name,
        subtitle: body.subtitle ?? prev.subtitle,
        pinned: body.pinned ?? prev.pinned,
        description: body.description ?? prev.description,
        dmNotes: body.dmNotes ?? prev.dmNotes,
        access: body.access !== undefined ? normalizeAccess(body.access) : prev.access,
        meta: body.meta !== undefined ? { ...prevMeta, ...body.meta } : prevMeta,
        updatedAt: new Date()
      })
      .where(eq(loreEntries.id, id))
      .returning();

    fastify.realtime?.emitPublic('lore:updated', { updatedAt: updated.updatedAt.toISOString() });
    return { ok: true, entry: toEntryDto(updated, request.auth.account, true) };
  });

  fastify.delete('/api/lore/entries/:id', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { id } = request.params as { id: string };
    const deleted = await db.delete(loreEntries).where(eq(loreEntries.id, id)).returning({ id: loreEntries.id });
    if (deleted.length === 0) {
      return reply.code(404).send({ error: 'Запись лора не найдена' });
    }

    fastify.realtime?.emitPublic('lore:updated', { updatedAt: new Date().toISOString() });
    return { ok: true, id };
  });

  fastify.patch('/api/lore/tharizdun', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const parsed = TharizdunToggleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Укажите visibleToPlayers: boolean' });
    }

    const deities = await db.select().from(loreEntries).where(eq(loreEntries.kind, 'deity'));
    const target = deities.find(
      (d) =>
        d.id.toLowerCase().includes('tharizdun') ||
        d.name.toLowerCase().includes('тариздун') ||
        d.name.toLowerCase().includes('tharizdun')
    );
    if (!target) {
      return reply.code(404).send({ error: 'Запись Тариздуна не найдена' });
    }

    const prevMeta = (target.meta && typeof target.meta === 'object' ? target.meta : {}) as Record<string, unknown>;
    const visible = parsed.data.visibleToPlayers;
    const [updated] = await db
      .update(loreEntries)
      .set({
        access: visible ? { mode: 'all', accounts: [] } : { mode: 'hidden', accounts: [] },
        meta: { ...prevMeta, tharizdunVisibleToPlayers: visible },
        updatedAt: new Date()
      })
      .where(eq(loreEntries.id, target.id))
      .returning();

    fastify.realtime?.emitPublic('lore:updated', { updatedAt: updated.updatedAt.toISOString() });
    return { ok: true, entry: toEntryDto(updated, request.auth.account, true) };
  });
};
