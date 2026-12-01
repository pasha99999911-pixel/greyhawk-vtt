import type { FastifyPluginAsync } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type {
  CampaignPlotStateDto,
  CampaignQuestItem,
  CampaignSceneSetItem,
  CampaignSessionItem
} from '@greyhawk/shared';
import { db } from '../db/index.js';
import { campaignPlotStore } from '../db/schema.js';
import { requireDm } from '../plugins/auth-guard.js';

const SessionEncounterMonsterSchema = z.object({
  monsterId: z.string().trim().max(160).optional(),
  name: z.string().trim().min(1).max(200),
  count: z.coerce.number().int().min(1).max(50).default(1),
  cr: z.string().trim().max(32).optional()
});

const SessionSceneItemSchema = z.object({
  id: z.string().trim().min(1).max(120),
  title: z.string().trim().max(240).default('Новая сцена'),
  kind: z.enum(['intro', 'social', 'explore', 'combat', 'climax']).default('explore'),
  done: z.boolean().default(false),
  readAloud: z.string().max(12_000).default(''),
  dmNotes: z.string().max(20_000).default(''),
  encounterMonsters: z.array(SessionEncounterMonsterSchema).max(40).default([])
});

const SessionClueItemSchema = z.object({
  id: z.string().trim().min(1).max(120),
  text: z.string().max(2000).default(''),
  found: z.boolean().default(false)
});

const CampaignSessionItemSchema = z.object({
  id: z.string().trim().min(1).max(120),
  number: z.coerce.number().int().min(0).max(9999).default(1),
  title: z.string().trim().min(1).max(240),
  status: z.enum(['draft', 'ready', 'done']).default('draft'),
  oerthDate: z.string().max(200).default(''),
  hook: z.string().max(12_000).default(''),
  goals: z.string().max(12_000).default(''),
  scenes: z.array(SessionSceneItemSchema).max(100).default([]),
  clues: z.array(SessionClueItemSchema).max(150).default([]),
  npcs: z.string().max(12_000).default(''),
  loot: z.string().max(12_000).default(''),
  recap: z.string().max(20_000).default(''),
  updatedAt: z.string().max(80).default(() => new Date().toISOString())
});

const CampaignQuestItemSchema = z.object({
  id: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(240),
  status: z.enum(['active', 'background', 'completed', 'failed']).default('active'),
  giver: z.string().max(200).default(''),
  location: z.string().max(200).default(''),
  reward: z.string().max(400).default(''),
  oerthDate: z.string().max(200).default(''),
  description: z.string().max(12_000).default(''),
  dmNotes: z.string().max(20_000).default(''),
  updatedAt: z.string().max(80).default(() => new Date().toISOString())
});

const CampaignSceneSetItemSchema = z.object({
  id: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(240),
  category: z.string().trim().max(120).default('Общее'),
  description: z.string().max(12_000).default(''),
  scenes: z.array(SessionSceneItemSchema).max(200).default([]),
  updatedAt: z.string().max(80).default(() => new Date().toISOString())
});

const PatchPlotSchema = z.object({
  sessions: z.array(CampaignSessionItemSchema).max(300).optional(),
  sceneSets: z.array(CampaignSceneSetItemSchema).max(300).optional(),
  quests: z.array(CampaignQuestItemSchema).max(300).optional()
});

async function ensurePlotRow() {
  const [existing] = await db
    .select()
    .from(campaignPlotStore)
    .where(eq(campaignPlotStore.id, 'default'))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(campaignPlotStore)
    .values({
      id: 'default',
      sessions: [],
      sceneSets: [],
      quests: []
    })
    .returning();
  return created;
}

function toPlotDto(row: typeof campaignPlotStore.$inferSelect): CampaignPlotStateDto {
  return {
    id: row.id,
    sessions: (Array.isArray(row.sessions) ? row.sessions : []) as CampaignSessionItem[],
    sceneSets: (Array.isArray(row.sceneSets) ? row.sceneSets : []) as CampaignSceneSetItem[],
    quests: (Array.isArray(row.quests) ? row.quests : []) as CampaignQuestItem[],
    updatedAt: row.updatedAt.toISOString()
  };
}

export const plotRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/plot', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const row = await ensurePlotRow();
    return {
      plot: toPlotDto(row)
    };
  });

  fastify.patch('/api/plot', async (request, reply) => {
    if (!requireDm(request, reply)) return;
    const parsed = PatchPlotSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Некорректные данные сюжета кампании'
      });
    }

    const prev = await ensurePlotRow();
    const body = parsed.data;

    const [updated] = await db
      .update(campaignPlotStore)
      .set({
        sessions: body.sessions ?? prev.sessions,
        sceneSets: body.sceneSets ?? prev.sceneSets,
        quests: body.quests ?? prev.quests,
        updatedAt: new Date()
      })
      .where(eq(campaignPlotStore.id, 'default'))
      .returning();

    fastify.realtime?.emitDm('plot:updated', { updatedAt: updated.updatedAt.toISOString() });
    return {
      ok: true,
      plot: toPlotDto(updated)
    };
  });
};
