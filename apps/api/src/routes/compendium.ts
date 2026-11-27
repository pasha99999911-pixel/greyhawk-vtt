import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { and, asc, eq, ilike, or, sql as drizzleSql } from 'drizzle-orm';
import { z } from 'zod';
import {
  AccessRuleSchema,
  canViewItem,
  normalizeAccess,
  type FeatDto,
  type MonsterDto,
  type SpellDto
} from '@greyhawk/shared';
import { db } from '../db/index.js';
import { compendiumFeats, compendiumMonsters, compendiumSpells } from '../db/schema.js';
import { requireDm } from '../plugins/auth-guard.js';

const MonstersQuerySchema = z.object({
  q: z.string().trim().optional(),
  folder: z.string().trim().optional(),
  cr: z.string().trim().optional(),
  type: z.string().trim().optional(),
  isHorde: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  offset: z.coerce.number().int().min(0).default(0)
});

const SpellsQuerySchema = z.object({
  q: z.string().trim().optional(),
  level: z.coerce.number().int().min(0).max(9).optional(),
  school: z.string().trim().optional(),
  sourceGroup: z.string().trim().optional(),
  homebrew: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  offset: z.coerce.number().int().min(0).default(0)
});

const FeatsQuerySchema = z.object({
  q: z.string().trim().optional(),
  hasReq: z.enum(['true', 'false']).optional(),
  homebrew: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  offset: z.coerce.number().int().min(0).default(0)
});

const CreateMonsterSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  name: z.string().trim().min(1).max(200),
  nameEn: z.string().trim().max(200).default(''),
  cr: z.string().trim().max(32).default('0'),
  type: z.string().trim().max(100).default('humanoid'),
  folder: z.string().trim().max(120).default(''),
  isHorde: z.boolean().default(false),
  data: z.record(z.unknown()).default({})
});

const PatchMonsterSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  nameEn: z.string().trim().max(200).optional(),
  cr: z.string().trim().max(32).optional(),
  type: z.string().trim().max(100).optional(),
  folder: z.string().trim().max(120).optional(),
  isHorde: z.boolean().optional(),
  isDeleted: z.boolean().optional(),
  data: z.record(z.unknown()).optional()
});

const CreateSpellSchema = z.object({
  slug: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(200),
  nameEn: z.string().trim().max(200).default(''),
  level: z.number().int().min(0).max(9).default(0),
  school: z.string().trim().max(80).default(''),
  sourceGroup: z.string().trim().max(80).default('HB'),
  homebrew: z.boolean().default(true),
  access: AccessRuleSchema.optional(),
  data: z.record(z.unknown()).default({})
});

const PatchSpellSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  nameEn: z.string().trim().max(200).optional(),
  level: z.number().int().min(0).max(9).optional(),
  school: z.string().trim().max(80).optional(),
  sourceGroup: z.string().trim().max(80).optional(),
  homebrew: z.boolean().optional(),
  isDeleted: z.boolean().optional(),
  access: AccessRuleSchema.optional(),
  data: z.record(z.unknown()).optional()
});

const CreateFeatSchema = z.object({
  slug: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(200),
  nameEn: z.string().trim().max(200).default(''),
  hasReq: z.boolean().default(false),
  homebrew: z.boolean().default(true),
  access: AccessRuleSchema.optional(),
  data: z.record(z.unknown()).default({})
});

const PatchFeatSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  nameEn: z.string().trim().max(200).optional(),
  hasReq: z.boolean().optional(),
  homebrew: z.boolean().optional(),
  isDeleted: z.boolean().optional(),
  access: AccessRuleSchema.optional(),
  data: z.record(z.unknown()).optional()
});

const MONSTER_TYPE_ALIASES: Record<string, string[]> = {
  aberration: ['aberration', 'аберрация'],
  beast: ['beast', 'зверь'],
  celestial: ['celestial', 'небожитель'],
  construct: ['construct', 'конструкт'],
  dragon: ['dragon', 'дракон'],
  elemental: ['elemental', 'элементаль'],
  fey: ['fey', 'фея'],
  fiend: ['fiend', 'исчадие'],
  giant: ['giant', 'великан'],
  humanoid: ['humanoid', 'гуманоид'],
  monstrosity: ['monstrosity', 'чудовище'],
  ooze: ['ooze', 'слизь'],
  plant: ['plant', 'растение'],
  undead: ['undead', 'нежить']
};

function makeSlug(prefix: string, name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04FF]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const rand = randomBytes(3).toString('hex');
  return `${prefix}_${base || 'item'}_${rand}`;
}

function toMonsterDto(row: typeof compendiumMonsters.$inferSelect): MonsterDto {
  return {
    id: row.id,
    name: row.name,
    nameEn: row.nameEn,
    cr: row.cr,
    type: row.type,
    folder: row.folder,
    isHorde: row.isHorde,
    isCustom: row.isCustom,
    isDeleted: row.isDeleted,
    data: (row.data && typeof row.data === 'object' ? row.data : {}) as Record<string, unknown>,
    updatedAt: row.updatedAt.toISOString()
  };
}

function toSpellDto(row: typeof compendiumSpells.$inferSelect): SpellDto {
  return {
    slug: row.slug,
    name: row.name,
    nameEn: row.nameEn,
    level: row.level,
    school: row.school,
    sourceGroup: row.sourceGroup,
    homebrew: row.homebrew,
    isCustom: row.isCustom,
    isOverridden: row.isOverridden,
    isDeleted: row.isDeleted,
    access: normalizeAccess(row.access),
    data: (row.data && typeof row.data === 'object' ? row.data : {}) as Record<string, unknown>,
    updatedAt: row.updatedAt.toISOString()
  };
}

function toFeatDto(row: typeof compendiumFeats.$inferSelect): FeatDto {
  return {
    slug: row.slug,
    name: row.name,
    nameEn: row.nameEn,
    hasReq: row.hasReq,
    homebrew: row.homebrew,
    isCustom: row.isCustom,
    isOverridden: row.isOverridden,
    isDeleted: row.isDeleted,
    access: normalizeAccess(row.access),
    data: (row.data && typeof row.data === 'object' ? row.data : {}) as Record<string, unknown>,
    updatedAt: row.updatedAt.toISOString()
  };
}

export const compendiumRoutes: FastifyPluginAsync = async (fastify) => {
  // ---------------- MONSTERS ----------------
  fastify.get('/api/compendium/monsters', async (request, reply) => {
    const parsed = MonstersQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Некорректные параметры запроса monsters' });
    }
    const { q, folder, cr, type, isHorde, limit, offset } = parsed.data;

    const conditions = [eq(compendiumMonsters.isDeleted, false)];
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(compendiumMonsters.name, pattern),
          ilike(compendiumMonsters.nameEn, pattern),
          ilike(compendiumMonsters.type, pattern),
          ilike(compendiumMonsters.folder, pattern)
        )!
      );
    }
    if (folder) conditions.push(eq(compendiumMonsters.folder, folder));
    if (cr) conditions.push(eq(compendiumMonsters.cr, cr));
    if (type) {
      const lowType = type.trim().toLowerCase();
      const aliases =
        MONSTER_TYPE_ALIASES[lowType] ??
        Object.values(MONSTER_TYPE_ALIASES).find((list) => list.includes(lowType)) ??
        [type];
      conditions.push(or(...aliases.map((a) => ilike(compendiumMonsters.type, `%${a}%`)))!);
    }
    if (isHorde !== undefined) conditions.push(eq(compendiumMonsters.isHorde, isHorde === 'true'));

    const whereClause = and(...conditions);

    const [rows, countRows, folderRows] = await Promise.all([
      db
        .select()
        .from(compendiumMonsters)
        .where(whereClause)
        .orderBy(asc(compendiumMonsters.name))
        .limit(limit)
        .offset(offset),
      db
        .select({ count: drizzleSql<number>`count(*)::int` })
        .from(compendiumMonsters)
        .where(whereClause),
      db
        .selectDistinct({ folder: compendiumMonsters.folder })
        .from(compendiumMonsters)
        .where(eq(compendiumMonsters.isDeleted, false))
        .orderBy(asc(compendiumMonsters.folder))
    ]);

    return {
      items: rows.map(toMonsterDto),
      total: countRows[0]?.count ?? 0,
      limit,
      offset,
      folders: folderRows.map((r) => r.folder).filter(Boolean)
    };
  });

  fastify.get('/api/compendium/monsters/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const [row] = await db.select().from(compendiumMonsters).where(eq(compendiumMonsters.id, id)).limit(1);
    if (!row || (row.isDeleted && !request.auth.isDm)) {
      return reply.code(404).send({ error: 'Монстр не найден' });
    }
    return { item: toMonsterDto(row) };
  });

  fastify.post('/api/compendium/monsters', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const parsed = CreateMonsterSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные монстра' });
    }

    const body = parsed.data;
    const id = body.id || makeSlug('mon', body.name);
    const [dup] = await db.select({ id: compendiumMonsters.id }).from(compendiumMonsters).where(eq(compendiumMonsters.id, id)).limit(1);
    if (dup) {
      return reply.code(409).send({ error: 'Монстр с таким ID уже существует' });
    }

    const [created] = await db
      .insert(compendiumMonsters)
      .values({
        id,
        name: body.name,
        nameEn: body.nameEn,
        cr: body.cr,
        type: body.type,
        folder: body.folder,
        isHorde: body.isHorde,
        isCustom: true,
        isDeleted: false,
        data: { ...body.data, id, name: body.name, name_en: body.nameEn, cr: body.cr, type: body.type, folder: body.folder, isHorde: body.isHorde }
      })
      .returning();

    fastify.realtime?.emitPublic('compendium:updated', { kind: 'monsters', action: 'create', id: created.id });
    return reply.code(201).send({ ok: true, item: toMonsterDto(created) });
  });

  fastify.patch('/api/compendium/monsters/:id', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { id } = request.params as { id: string };
    const parsed = PatchMonsterSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные обновления' });
    }

    const [prev] = await db.select().from(compendiumMonsters).where(eq(compendiumMonsters.id, id)).limit(1);
    if (!prev) {
      return reply.code(404).send({ error: 'Монстр не найден' });
    }

    const body = parsed.data;
    const prevData = (prev.data && typeof prev.data === 'object' ? prev.data : {}) as Record<string, unknown>;
    const [updated] = await db
      .update(compendiumMonsters)
      .set({
        name: body.name ?? prev.name,
        nameEn: body.nameEn ?? prev.nameEn,
        cr: body.cr ?? prev.cr,
        type: body.type ?? prev.type,
        folder: body.folder ?? prev.folder,
        isHorde: body.isHorde ?? prev.isHorde,
        isDeleted: body.isDeleted ?? prev.isDeleted,
        data: body.data !== undefined ? { ...prevData, ...body.data } : prevData,
        updatedAt: new Date()
      })
      .where(eq(compendiumMonsters.id, id))
      .returning();

    fastify.realtime?.emitPublic('compendium:updated', { kind: 'monsters', action: 'update', id: updated.id });
    return { ok: true, item: toMonsterDto(updated) };
  });

  fastify.delete('/api/compendium/monsters/:id', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { id } = request.params as { id: string };
    const [updated] = await db
      .update(compendiumMonsters)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(eq(compendiumMonsters.id, id))
      .returning({ id: compendiumMonsters.id });

    if (!updated) {
      return reply.code(404).send({ error: 'Монстр не найден' });
    }

    fastify.realtime?.emitPublic('compendium:updated', { kind: 'monsters', action: 'delete', id: updated.id });
    return { ok: true, id: updated.id };
  });

  // ---------------- SPELLS ----------------
  fastify.get('/api/compendium/spells', async (request, reply) => {
    const parsed = SpellsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Некорректные параметры запроса spells' });
    }
    const { q, level, school, sourceGroup, homebrew, limit, offset } = parsed.data;

    const conditions = [eq(compendiumSpells.isDeleted, false)];
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(compendiumSpells.name, pattern),
          ilike(compendiumSpells.nameEn, pattern),
          ilike(compendiumSpells.slug, pattern)
        )!
      );
    }
    if (level !== undefined) conditions.push(eq(compendiumSpells.level, level));
    if (school) conditions.push(ilike(compendiumSpells.school, `%${school}%`));
    if (sourceGroup) conditions.push(eq(compendiumSpells.sourceGroup, sourceGroup));
    if (homebrew !== undefined) conditions.push(eq(compendiumSpells.homebrew, homebrew === 'true'));

    const allMatched = await db
      .select()
      .from(compendiumSpells)
      .where(and(...conditions))
      .orderBy(asc(compendiumSpells.level), asc(compendiumSpells.name));

    const visible = allMatched.filter((row) =>
      canViewItem({ access: row.access }, request.auth.account, request.auth.isDm)
    );

    const paged = visible.slice(offset, offset + limit).map(toSpellDto);
    return {
      items: paged,
      total: visible.length,
      limit,
      offset
    };
  });

  fastify.get('/api/compendium/spells/:slug', async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const [row] = await db.select().from(compendiumSpells).where(eq(compendiumSpells.slug, slug)).limit(1);
    if (!row || (row.isDeleted && !request.auth.isDm)) {
      return reply.code(404).send({ error: 'Заклинание не найдено' });
    }
    if (!canViewItem({ access: row.access }, request.auth.account, request.auth.isDm)) {
      return reply.code(404).send({ error: 'Заклинание не найдено' });
    }
    return { item: toSpellDto(row) };
  });

  fastify.post('/api/compendium/spells', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const parsed = CreateSpellSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные заклинания' });
    }

    const body = parsed.data;
    const slug = body.slug || makeSlug('sp', body.name);
    const [dup] = await db.select({ slug: compendiumSpells.slug }).from(compendiumSpells).where(eq(compendiumSpells.slug, slug)).limit(1);
    if (dup) {
      return reply.code(409).send({ error: 'Заклинание с таким slug уже существует' });
    }

    const access = normalizeAccess(body.access);
    const [created] = await db
      .insert(compendiumSpells)
      .values({
        slug,
        name: body.name,
        nameEn: body.nameEn,
        level: body.level,
        school: body.school,
        sourceGroup: body.sourceGroup,
        homebrew: body.homebrew,
        isCustom: true,
        isOverridden: false,
        isDeleted: false,
        access,
        data: { ...body.data, name: body.name, name_en: body.nameEn, level: body.level, school: body.school, source_group: body.sourceGroup, homebrew: body.homebrew }
      })
      .returning();

    if (access.mode === 'all') {
      fastify.realtime?.emitPublic('compendium:updated', { kind: 'spells', action: 'create', slug: created.slug });
    } else {
      fastify.realtime?.emitDm('compendium:updated', { kind: 'spells', action: 'create', slug: created.slug });
    }
    return reply.code(201).send({ ok: true, item: toSpellDto(created) });
  });

  fastify.patch('/api/compendium/spells/:slug', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { slug } = request.params as { slug: string };
    const parsed = PatchSpellSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные обновления' });
    }

    const [prev] = await db.select().from(compendiumSpells).where(eq(compendiumSpells.slug, slug)).limit(1);
    if (!prev) {
      return reply.code(404).send({ error: 'Заклинание не найдено' });
    }

    const body = parsed.data;
    const nextAccess = body.access !== undefined ? normalizeAccess(body.access) : normalizeAccess(prev.access);
    const prevData = (prev.data && typeof prev.data === 'object' ? prev.data : {}) as Record<string, unknown>;
    const [updated] = await db
      .update(compendiumSpells)
      .set({
        name: body.name ?? prev.name,
        nameEn: body.nameEn ?? prev.nameEn,
        level: body.level ?? prev.level,
        school: body.school ?? prev.school,
        sourceGroup: body.sourceGroup ?? prev.sourceGroup,
        homebrew: body.homebrew ?? prev.homebrew,
        isOverridden: prev.isCustom ? prev.isOverridden : true,
        isDeleted: body.isDeleted ?? prev.isDeleted,
        access: nextAccess,
        data: body.data !== undefined ? { ...prevData, ...body.data } : prevData,
        updatedAt: new Date()
      })
      .where(eq(compendiumSpells.slug, slug))
      .returning();

    if (nextAccess.mode === 'all') {
      fastify.realtime?.emitPublic('compendium:updated', { kind: 'spells', action: 'update', slug: updated.slug });
    } else {
      fastify.realtime?.emitDm('compendium:updated', { kind: 'spells', action: 'update', slug: updated.slug });
    }
    return { ok: true, item: toSpellDto(updated) };
  });

  fastify.delete('/api/compendium/spells/:slug', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { slug } = request.params as { slug: string };
    const [updated] = await db
      .update(compendiumSpells)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(eq(compendiumSpells.slug, slug))
      .returning({ slug: compendiumSpells.slug, access: compendiumSpells.access });

    if (!updated) {
      return reply.code(404).send({ error: 'Заклинание не найдено' });
    }

    if (normalizeAccess(updated.access).mode === 'all') {
      fastify.realtime?.emitPublic('compendium:updated', { kind: 'spells', action: 'delete', slug: updated.slug });
    } else {
      fastify.realtime?.emitDm('compendium:updated', { kind: 'spells', action: 'delete', slug: updated.slug });
    }
    return { ok: true, slug: updated.slug };
  });

  // ---------------- FEATS ----------------
  fastify.get('/api/compendium/feats', async (request, reply) => {
    const parsed = FeatsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Некорректные параметры запроса feats' });
    }
    const { q, hasReq, homebrew, limit, offset } = parsed.data;

    const conditions = [eq(compendiumFeats.isDeleted, false)];
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(compendiumFeats.name, pattern),
          ilike(compendiumFeats.nameEn, pattern),
          ilike(compendiumFeats.slug, pattern)
        )!
      );
    }
    if (hasReq !== undefined) conditions.push(eq(compendiumFeats.hasReq, hasReq === 'true'));
    if (homebrew !== undefined) conditions.push(eq(compendiumFeats.homebrew, homebrew === 'true'));

    const allMatched = await db
      .select()
      .from(compendiumFeats)
      .where(and(...conditions))
      .orderBy(asc(compendiumFeats.name));

    const visible = allMatched.filter((row) =>
      canViewItem({ access: row.access }, request.auth.account, request.auth.isDm)
    );

    const paged = visible.slice(offset, offset + limit).map(toFeatDto);
    return {
      items: paged,
      total: visible.length,
      limit,
      offset
    };
  });

  fastify.get('/api/compendium/feats/:slug', async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const [row] = await db.select().from(compendiumFeats).where(eq(compendiumFeats.slug, slug)).limit(1);
    if (!row || (row.isDeleted && !request.auth.isDm)) {
      return reply.code(404).send({ error: 'Черта не найдена' });
    }
    if (!canViewItem({ access: row.access }, request.auth.account, request.auth.isDm)) {
      return reply.code(404).send({ error: 'Черта не найдена' });
    }
    return { item: toFeatDto(row) };
  });

  fastify.post('/api/compendium/feats', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const parsed = CreateFeatSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные черты' });
    }

    const body = parsed.data;
    const slug = body.slug || makeSlug('ft', body.name);
    const [dup] = await db.select({ slug: compendiumFeats.slug }).from(compendiumFeats).where(eq(compendiumFeats.slug, slug)).limit(1);
    if (dup) {
      return reply.code(409).send({ error: 'Черта с таким slug уже существует' });
    }

    const access = normalizeAccess(body.access);
    const [created] = await db
      .insert(compendiumFeats)
      .values({
        slug,
        name: body.name,
        nameEn: body.nameEn,
        hasReq: body.hasReq,
        homebrew: body.homebrew,
        isCustom: true,
        isOverridden: false,
        isDeleted: false,
        access,
        data: { ...body.data, name: body.name, name_en: body.nameEn, has_req: body.hasReq, homebrew: body.homebrew }
      })
      .returning();

    if (access.mode === 'all') {
      fastify.realtime?.emitPublic('compendium:updated', { kind: 'feats', action: 'create', slug: created.slug });
    } else {
      fastify.realtime?.emitDm('compendium:updated', { kind: 'feats', action: 'create', slug: created.slug });
    }
    return reply.code(201).send({ ok: true, item: toFeatDto(created) });
  });

  fastify.patch('/api/compendium/feats/:slug', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { slug } = request.params as { slug: string };
    const parsed = PatchFeatSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные обновления' });
    }

    const [prev] = await db.select().from(compendiumFeats).where(eq(compendiumFeats.slug, slug)).limit(1);
    if (!prev) {
      return reply.code(404).send({ error: 'Черта не найдена' });
    }

    const body = parsed.data;
    const nextAccess = body.access !== undefined ? normalizeAccess(body.access) : normalizeAccess(prev.access);
    const prevData = (prev.data && typeof prev.data === 'object' ? prev.data : {}) as Record<string, unknown>;
    const [updated] = await db
      .update(compendiumFeats)
      .set({
        name: body.name ?? prev.name,
        nameEn: body.nameEn ?? prev.nameEn,
        hasReq: body.hasReq ?? prev.hasReq,
        homebrew: body.homebrew ?? prev.homebrew,
        isOverridden: prev.isCustom ? prev.isOverridden : true,
        isDeleted: body.isDeleted ?? prev.isDeleted,
        access: nextAccess,
        data: body.data !== undefined ? { ...prevData, ...body.data } : prevData,
        updatedAt: new Date()
      })
      .where(eq(compendiumFeats.slug, slug))
      .returning();

    if (nextAccess.mode === 'all') {
      fastify.realtime?.emitPublic('compendium:updated', { kind: 'feats', action: 'update', slug: updated.slug });
    } else {
      fastify.realtime?.emitDm('compendium:updated', { kind: 'feats', action: 'update', slug: updated.slug });
    }
    return { ok: true, item: toFeatDto(updated) };
  });

  fastify.delete('/api/compendium/feats/:slug', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const { slug } = request.params as { slug: string };
    const [updated] = await db
      .update(compendiumFeats)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(eq(compendiumFeats.slug, slug))
      .returning({ slug: compendiumFeats.slug, access: compendiumFeats.access });

    if (!updated) {
      return reply.code(404).send({ error: 'Черта не найдена' });
    }

    if (normalizeAccess(updated.access).mode === 'all') {
      fastify.realtime?.emitPublic('compendium:updated', { kind: 'feats', action: 'delete', slug: updated.slug });
    } else {
      fastify.realtime?.emitDm('compendium:updated', { kind: 'feats', action: 'delete', slug: updated.slug });
    }
    return { ok: true, slug: updated.slug };
  });
};
