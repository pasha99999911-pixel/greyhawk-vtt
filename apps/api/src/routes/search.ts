import type { FastifyPluginAsync } from 'fastify';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { z } from 'zod';
import {
  canViewItem,
  isStructuredClassData,
  type CampaignQuestItem,
  type CampaignSceneSetItem,
  type CampaignSessionItem,
  type ClassContentBlock
} from '@greyhawk/shared';
import { db } from '../db/index.js';
import {
  campaignPlotStore,
  compendiumEntries,
  compendiumFeats,
  compendiumMonsters,
  compendiumSpells,
  dmNotesStore,
  loreEntries,
  mapStateStore
} from '../db/schema.js';

export type SearchResultKind =
  | 'monster'
  | 'spell'
  | 'feat'
  | 'entry'
  | 'class_feature'
  | 'lore'
  | 'map'
  | 'dm_note'
  | 'plot_session'
  | 'plot_scene_set'
  | 'plot_quest';

export interface GlobalSearchItem {
  kind: SearchResultKind;
  id: string;
  title: string;
  subtitle: string;
  snippet?: string;
  category?: string;
  meta?: Record<string, unknown>;
}

const SearchQuerySchema = z.object({
  q: z.string().trim().max(120).default(''),
  limit: z.coerce.number().int().min(1).max(60).default(36)
});

const ENTRY_CATEGORY_LABEL: Record<string, string> = {
  race: 'Раса',
  class: 'Класс',
  background: 'Предыстория',
  equipment: 'Снаряжение'
};

const LORE_KIND_LABEL: Record<string, string> = {
  deity: 'Божество',
  location: 'Локация / Магазин',
  character: 'Персонаж',
  lore: 'Статья Лора'
};

function sanitizeSnippet(raw: unknown, maxLen = 280): string {
  const str = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!str) return '';
  return str.length > maxLen ? `${str.slice(0, maxLen)}…` : str;
}

function normalizeSearchText(raw: string): string {
  return raw.toLowerCase().replace(/ё/g, 'е');
}

function extractBlocksSnippet(blocks: ClassContentBlock[] | undefined): string {
  if (!Array.isArray(blocks)) return '';
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === 'paragraph' || b.type === 'quote') {
      const clean = b.text.replace(/\*\*/g, '').replace(/\*/g, '').trim();
      if (clean) parts.push(clean);
    } else if (b.type === 'list' && b.items.length > 0) {
      parts.push(b.items.slice(0, 2).join('; ').replace(/\*\*/g, '').replace(/\*/g, ''));
    }
    if (parts.join(' ').length >= 260) break;
  }
  return sanitizeSnippet(parts.join(' '));
}

export const searchRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/search', async (request, reply) => {
    const parsed = SearchQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Некорректный поисковый запрос' });
    }

    const q = parsed.data.q.trim();
    if (q.length < 2) {
      return { items: [], total: 0 };
    }

    const pattern = `%${q}%`;
    const qLower = q.toLowerCase();
    const qNorm = normalizeSearchText(q);
    const isDm = request.auth.isDm;
    const viewer = request.auth.account;

    const [monsters, spells, feats, entries, classEntries, loreRows, mapRow, dmNotes, plotRow] = await Promise.all([
      db
        .select()
        .from(compendiumMonsters)
        .where(
          and(
            eq(compendiumMonsters.isDeleted, false),
            or(
              ilike(compendiumMonsters.name, pattern),
              ilike(compendiumMonsters.nameEn, pattern),
              ilike(compendiumMonsters.folder, pattern)
            )
          )
        )
        .limit(8),

      db
        .select()
        .from(compendiumSpells)
        .where(
          and(
            eq(compendiumSpells.isDeleted, false),
            or(ilike(compendiumSpells.name, pattern), ilike(compendiumSpells.nameEn, pattern))
          )
        )
        .limit(16),

      db
        .select()
        .from(compendiumFeats)
        .where(
          and(
            eq(compendiumFeats.isDeleted, false),
            or(ilike(compendiumFeats.name, pattern), ilike(compendiumFeats.nameEn, pattern))
          )
        )
        .limit(12),

      db
        .select()
        .from(compendiumEntries)
        .where(
          and(
            eq(compendiumEntries.isDeleted, false),
            or(ilike(compendiumEntries.name, pattern), ilike(compendiumEntries.nameEn, pattern))
          )
        )
        .limit(16),

      db
        .select()
        .from(compendiumEntries)
        .where(and(eq(compendiumEntries.isDeleted, false), eq(compendiumEntries.category, 'class'))),

      db
        .select()
        .from(loreEntries)
        .where(
          or(
            ilike(loreEntries.name, pattern),
            ilike(loreEntries.subtitle, pattern),
            ilike(loreEntries.description, pattern)
          )
        )
        .limit(16),

      db.select().from(mapStateStore).where(eq(mapStateStore.id, 'greyhawk')).limit(1),

      isDm
        ? db
            .select()
            .from(dmNotesStore)
            .where(or(ilike(dmNotesStore.title, pattern), ilike(dmNotesStore.body, pattern)))
            .orderBy(desc(dmNotesStore.pinned), desc(dmNotesStore.updatedAt))
            .limit(6)
        : Promise.resolve([]),

      isDm
        ? db.select().from(campaignPlotStore).where(eq(campaignPlotStore.id, 'default')).limit(1)
        : Promise.resolve([])
    ]);

    const items: GlobalSearchItem[] = [];

    for (const m of monsters) {
      const mData = (m.data ?? {}) as Record<string, unknown>;
      items.push({
        kind: 'monster',
        id: m.id,
        title: m.name,
        subtitle: `Монстр • КО ${m.cr}${m.isHorde ? ' • Орда' : ''}`,
        snippet: `КЗ ${String(mData.ac ?? '—')} • ХП ${String(mData.hp ?? '—')} • Скорость ${String(mData.speed ?? '30 фт.')}`,
        meta: {
          cr: m.cr,
          type: m.type,
          isHorde: m.isHorde,
          ac: mData.ac,
          hp: mData.hp,
          speed: mData.speed,
          dr: mData.dr,
          di: mData.di,
          dv: mData.dv,
          ci: mData.ci,
          stats: mData.stats
        }
      });
    }

    let spellCount = 0;
    for (const s of spells) {
      if (spellCount >= 8) break;
      if (!canViewItem({ access: s.access }, viewer, isDm)) continue;
      spellCount += 1;
      items.push({
        kind: 'spell',
        id: s.slug,
        title: s.name,
        subtitle: `Заклинание • ${s.level === 0 ? 'Заговор' : `${s.level} уровень`}${s.school ? ` • ${s.school}` : ''}`,
        meta: { slug: s.slug, level: s.level }
      });
    }

    let featCount = 0;
    for (const f of feats) {
      if (featCount >= 6) break;
      if (!canViewItem({ access: f.access }, viewer, isDm)) continue;
      featCount += 1;
      const fData = (f.data ?? {}) as Record<string, unknown>;
      items.push({
        kind: 'feat',
        id: f.slug,
        title: f.name,
        subtitle: 'Черта',
        snippet: sanitizeSnippet(fData.desc || fData.description || fData.text || fData.req)
      });
    }

    let entryCount = 0;
    for (const e of entries) {
      if (entryCount >= 8) break;
      if (!canViewItem({ access: e.access }, viewer, isDm)) continue;
      entryCount += 1;
      const eData = (e.data ?? {}) as Record<string, unknown>;
      items.push({
        kind: 'entry',
        id: e.slug,
        category: e.category,
        title: e.name,
        subtitle: ENTRY_CATEGORY_LABEL[e.category] ?? 'Справочник',
        snippet: sanitizeSnippet(eData.desc || eData.description || eData.cost || eData.text),
        meta: { category: e.category, cost: eData.cost, weight: eData.weight }
      });
    }

    const classMatches: Array<{ score: number; item: GlobalSearchItem }> = [];
    for (const cls of classEntries) {
      if (!canViewItem({ access: cls.access }, viewer, isDm)) continue;
      if (!isStructuredClassData(cls.data)) continue;

      for (const feat of cls.data.features) {
        const fNorm = normalizeSearchText(feat.name);
        if (!fNorm.includes(qNorm)) continue;
        const score = fNorm === qNorm ? 0 : fNorm.startsWith(qNorm) ? 1 : 2;
        classMatches.push({
          score,
          item: {
            kind: 'class_feature',
            id: `${cls.slug}::${feat.id}`,
            category: 'class',
            title: feat.name,
            subtitle: `${cls.name} • ${feat.level} ур.`,
            snippet: feat.snippet ? sanitizeSnippet(feat.snippet) : extractBlocksSnippet(feat.blocks),
            meta: {
              classSlug: cls.slug,
              className: cls.name,
              featureId: feat.id,
              featureName: feat.name,
              level: feat.level
            }
          }
        });
      }

      for (const sub of cls.data.subclasses ?? []) {
        const sNorm = normalizeSearchText(sub.name);
        if (sNorm.includes(qNorm)) {
          const score = sNorm === qNorm ? 3 : sNorm.startsWith(qNorm) ? 4 : 5;
          classMatches.push({
            score,
            item: {
              kind: 'class_feature',
              id: `${cls.slug}::sub::${sub.id}`,
              category: 'class',
              title: sub.name,
              subtitle: `Подкласс • ${cls.name}${sub.source ? ` • ${sub.source}` : ''}`,
              snippet: extractBlocksSnippet(sub.descriptionBlocks),
              meta: {
                classSlug: cls.slug,
                className: cls.name,
                subclassId: sub.id,
                subclassName: sub.name
              }
            }
          });
        }

        for (const subFeat of sub.features ?? []) {
          const sfNorm = normalizeSearchText(subFeat.name);
          if (!sfNorm.includes(qNorm)) continue;
          const score = sfNorm === qNorm ? 6 : sfNorm.startsWith(qNorm) ? 7 : 8;
          classMatches.push({
            score,
            item: {
              kind: 'class_feature',
              id: `${cls.slug}::${sub.id}::${subFeat.id}`,
              category: 'class',
              title: subFeat.name,
              subtitle: `${cls.name} (${sub.name}) • ${subFeat.level} ур.`,
              snippet: subFeat.snippet ? sanitizeSnippet(subFeat.snippet) : extractBlocksSnippet(subFeat.blocks),
              meta: {
                classSlug: cls.slug,
                className: cls.name,
                subclassId: sub.id,
                subclassName: sub.name,
                featureId: subFeat.id,
                featureName: subFeat.name,
                level: subFeat.level
              }
            }
          });
        }
      }
    }

    classMatches.sort((a, b) => a.score - b.score || a.item.title.localeCompare(b.item.title, 'ru'));
    for (const match of classMatches.slice(0, 12)) {
      items.push(match.item);
    }

    let loreCount = 0;
    for (const l of loreRows) {
      if (loreCount >= 8) break;
      if (!isDm && l.id === 'deity_tharizdun') continue;
      if (!canViewItem({ access: l.access }, viewer, isDm)) continue;
      loreCount += 1;
      items.push({
        kind: 'lore',
        id: l.id,
        category: l.kind,
        title: l.name,
        subtitle: `${LORE_KIND_LABEL[l.kind] ?? 'Лор'}${l.subtitle ? ` • ${l.subtitle}` : ''}`,
        snippet: sanitizeSnippet(l.description)
      });
    }

    const rawMarkers = Array.isArray(mapRow[0]?.markers) ? mapRow[0].markers : [];
    let markerCount = 0;
    for (const mk of rawMarkers) {
      if (markerCount >= 5) break;
      if (!mk || typeof mk !== 'object') continue;
      const obj = mk as Record<string, unknown>;
      if (!isDm && !canViewItem(obj, viewer, false)) continue;
      const title = String(obj.title || obj.name || '').trim();
      const desc = String(obj.description || '');
      if (!title) continue;
      if (!title.toLowerCase().includes(qLower) && !desc.toLowerCase().includes(qLower)) continue;
      markerCount += 1;
      items.push({
        kind: 'map',
        id: String(obj.id || title),
        title,
        subtitle: `Метка карты${obj.category ? ` • ${String(obj.category)}` : ''}`,
        snippet: sanitizeSnippet(desc)
      });
    }

    if (isDm) {
      for (const n of dmNotes) {
        items.push({
          kind: 'dm_note',
          id: n.id,
          title: n.title,
          subtitle: `Заметка Мастера • ${n.category}${n.pinned ? ' • Закреплено' : ''}`,
          snippet: sanitizeSnippet(n.body)
        });
      }

      const plotSessions = (Array.isArray(plotRow[0]?.sessions) ? plotRow[0].sessions : []) as CampaignSessionItem[];
      const plotSceneSets = (Array.isArray(plotRow[0]?.sceneSets) ? plotRow[0].sceneSets : []) as CampaignSceneSetItem[];
      const plotQuests = (Array.isArray(plotRow[0]?.quests) ? plotRow[0].quests : []) as CampaignQuestItem[];
      const sessionStatusLabel: Record<string, string> = {
        draft: 'Черновик',
        ready: 'Готова',
        done: 'Проведена'
      };
      const questStatusLabel: Record<string, string> = {
        active: 'Активен',
        background: 'В фоне',
        completed: 'Выполнен',
        failed: 'Провален'
      };

      let plotSessionCount = 0;
      for (const s of plotSessions) {
        if (plotSessionCount >= 8) break;
        const sessionHaystack = normalizeSearchText(
          `${s.title} ${s.oerthDate} ${s.hook} ${s.goals} ${s.npcs} ${s.loot} ${s.recap} ${(s.clues ?? []).map((c) => c.text).join(' ')}`
        );
        const matchedScenes = (s.scenes ?? []).filter((sc) =>
          normalizeSearchText(`${sc.title} ${sc.readAloud} ${sc.dmNotes}`).includes(qNorm)
        );
        if (sessionHaystack.includes(qNorm) || matchedScenes.length > 0) {
          plotSessionCount += 1;
          const sceneHint = matchedScenes[0] ? `Сцена: ${matchedScenes[0].title}. ` : '';
          items.push({
            kind: 'plot_session',
            id: s.id,
            title: `Сессия #${s.number}: ${s.title}`,
            subtitle: `Сюжет • ${sessionStatusLabel[s.status] ?? s.status}${s.oerthDate ? ` • ${s.oerthDate}` : ''}`,
            snippet: sanitizeSnippet(`${sceneHint}${matchedScenes[0]?.readAloud || matchedScenes[0]?.dmNotes || s.hook || s.goals || s.recap}`),
            meta: { sessionId: s.id }
          });
        }
      }

      let plotSceneSetCount = 0;
      for (const set of plotSceneSets) {
        if (plotSceneSetCount >= 6) break;
        const setHaystack = normalizeSearchText(`${set.title} ${set.category} ${set.description}`);
        const matchedScenes = (set.scenes ?? []).filter((sc) =>
          normalizeSearchText(`${sc.title} ${sc.readAloud} ${sc.dmNotes}`).includes(qNorm)
        );
        if (setHaystack.includes(qNorm) || matchedScenes.length > 0) {
          plotSceneSetCount += 1;
          const sceneHint = matchedScenes[0] ? `Сцена: ${matchedScenes[0].title}. ` : '';
          items.push({
            kind: 'plot_scene_set',
            id: set.id,
            title: set.title,
            subtitle: `Набор сцен${set.category ? ` • ${set.category}` : ''} • ${(set.scenes ?? []).length} сцен`,
            snippet: sanitizeSnippet(
              `${sceneHint}${matchedScenes[0]?.readAloud || matchedScenes[0]?.dmNotes || set.description}`
            ),
            meta: { sceneSetId: set.id }
          });
        }
      }

      let plotQuestCount = 0;
      for (const quest of plotQuests) {
        if (plotQuestCount >= 6) break;
        const questHaystack = normalizeSearchText(
          `${quest.title} ${quest.giver} ${quest.location} ${quest.reward} ${quest.oerthDate} ${quest.description} ${quest.dmNotes}`
        );
        if (!questHaystack.includes(qNorm)) continue;
        plotQuestCount += 1;
        items.push({
          kind: 'plot_quest',
          id: quest.id,
          title: quest.title,
          subtitle: `Квест • ${questStatusLabel[quest.status] ?? quest.status}${quest.giver ? ` • ${quest.giver}` : ''}`,
          snippet: sanitizeSnippet(quest.description || quest.dmNotes),
          meta: { questId: quest.id }
        });
      }
    }

    const limited = items.slice(0, parsed.data.limit);
    return {
      items: limited,
      total: limited.length
    };
  });
};
