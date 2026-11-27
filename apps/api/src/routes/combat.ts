import type { FastifyPluginAsync } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  canViewItem,
  DiceRollRequestSchema,
  type CombatStateDto,
  type DiceLogEntry
} from '@greyhawk/shared';
import { db } from '../db/index.js';
import { combatEncounters } from '../db/schema.js';
import { requireDm } from '../plugins/auth-guard.js';
import { MAX_DICE_LOG_ENTRIES } from '../plugins/realtime.js';

const PatchCombatSchema = z.object({
  round: z.number().int().min(1).max(9999).optional(),
  activeTurnIdx: z.number().int().min(0).max(9999).optional(),
  combatants: z.array(z.record(z.unknown())).optional(),
  diceLog: z.array(z.record(z.unknown())).max(MAX_DICE_LOG_ENTRIES).optional()
});

async function ensureCombatRow() {
  const [existing] = await db
    .select()
    .from(combatEncounters)
    .where(eq(combatEncounters.id, 'active'))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(combatEncounters)
    .values({
      id: 'active',
      round: 1,
      activeTurnIdx: 0,
      combatants: [],
      diceLog: []
    })
    .returning();
  return created;
}

function toCombatDto(
  row: typeof combatEncounters.$inferSelect,
  viewer: Parameters<typeof canViewItem>[1],
  isDm: boolean
): CombatStateDto {
  const rawCombatants = Array.isArray(row.combatants) ? row.combatants : [];
  const rawDiceLog = Array.isArray(row.diceLog) ? (row.diceLog as DiceLogEntry[]) : [];

  if (isDm) {
    return {
      id: row.id,
      round: row.round,
      activeTurnIdx: row.activeTurnIdx,
      combatants: rawCombatants,
      diceLog: rawDiceLog,
      updatedAt: row.updatedAt.toISOString()
    };
  }

  const combatants = rawCombatants
    .filter((c) => {
      if (!c || typeof c !== 'object') return false;
      const obj = c as Record<string, unknown>;
      if (obj.hidden === true || obj.dmOnly === true || obj.secret === true) return false;
      return canViewItem(obj, viewer, false);
    })
    .map((c) => {
      const copy = { ...(c as Record<string, unknown>) };
      delete copy.dmNotes;
      delete copy.dm_notes;
      return copy;
    });

  const diceLog = rawDiceLog.filter((entry) => entry && entry.secret !== true);

  return {
    id: row.id,
    round: row.round,
    activeTurnIdx: row.activeTurnIdx,
    combatants,
    diceLog,
    updatedAt: row.updatedAt.toISOString()
  };
}

export const combatRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/combat', async (request) => {
    const row = await ensureCombatRow();
    return {
      combat: toCombatDto(row, request.auth.account, request.auth.isDm)
    };
  });

  fastify.patch('/api/combat', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const parsed = PatchCombatSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные боя' });
    }

    const prev = await ensureCombatRow();
    const body = parsed.data;
    const [updated] = await db
      .update(combatEncounters)
      .set({
        round: body.round ?? prev.round,
        activeTurnIdx: body.activeTurnIdx ?? prev.activeTurnIdx,
        combatants: body.combatants ?? prev.combatants,
        diceLog: body.diceLog !== undefined ? body.diceLog.slice(0, MAX_DICE_LOG_ENTRIES) : prev.diceLog,
        updatedAt: new Date()
      })
      .where(eq(combatEncounters.id, 'active'))
      .returning();

    fastify.realtime?.emitPublic('combat:updated', {
      round: updated.round,
      activeTurnIdx: updated.activeTurnIdx,
      updatedAt: updated.updatedAt.toISOString()
    });

    return {
      ok: true,
      combat: toCombatDto(updated, request.auth.account, true)
    };
  });

  fastify.post('/api/combat/roll', async (request, reply) => {
    const parsed = DiceRollRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректная формула броска' });
    }

    try {
      const entry = await fastify.realtime.recordAndBroadcastDiceRoll({
        formula: parsed.data.formula,
        label: parsed.data.label,
        secret: parsed.data.secret,
        auth: request.auth
      });
      return reply.code(201).send({ ok: true, entry });
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : 'Ошибка броска кубов' });
    }
  });

  fastify.delete('/api/combat/dice-log', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    await ensureCombatRow();
    const [updated] = await db
      .update(combatEncounters)
      .set({ diceLog: [], updatedAt: new Date() })
      .where(eq(combatEncounters.id, 'active'))
      .returning();

    fastify.realtime?.emitPublic('combat:updated', {
      round: updated.round,
      activeTurnIdx: updated.activeTurnIdx,
      updatedAt: updated.updatedAt.toISOString()
    });
    return { ok: true };
  });
};
