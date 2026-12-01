import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../server.js';
import { db } from '../db/index.js';
import { accounts, campaignPlotStore } from '../db/schema.js';
import { env } from '../env.js';

const PREFIX = `plotsec_${Date.now().toString(36)}_`;

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) return '';
  return raw.split(';')[0] ?? '';
}

describe('/api/plot and /api/search plot security', () => {
  let app: FastifyInstance;
  let dmCookie = '';
  let playerCookie = '';
  let createdPlayerId = '';
  let prevPlotRow: { sessions: unknown; sceneSets: unknown; quests: unknown } | null = null;

  const secretToken = `${PREFIX}тайна`;
  const testSessionId = `${PREFIX}sess_1`;
  const testSceneSetId = `${PREFIX}set_1`;
  const testQuestId = `${PREFIX}quest_1`;

  beforeAll(async () => {
    app = await buildServer();

    const [existing] = await db
      .select()
      .from(campaignPlotStore)
      .where(eq(campaignPlotStore.id, 'default'))
      .limit(1);
    if (existing) {
      prevPlotRow = {
        sessions: existing.sessions,
        sceneSets: existing.sceneSets,
        quests: existing.quests
      };
    }

    const dmRes = await app.inject({
      method: 'POST',
      url: '/api/auth/dm-login',
      payload: { password: env.DM_PASSWORD }
    });
    expect(dmRes.statusCode).toBe(200);
    dmCookie = extractCookie(dmRes.headers['set-cookie']);

    const playerUsername = `${PREFIX}player`;
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        username: playerUsername,
        displayName: 'Тест Игрок',
        password: 'test_password_123'
      }
    });
    expect(regRes.statusCode).toBe(201);
    playerCookie = extractCookie(regRes.headers['set-cookie']);
    const regJson = regRes.json() as { account?: { id: string } };
    createdPlayerId = regJson.account?.id ?? '';
  });

  afterAll(async () => {
    if (prevPlotRow) {
      await db
        .update(campaignPlotStore)
        .set({
          sessions: prevPlotRow.sessions,
          sceneSets: prevPlotRow.sceneSets,
          quests: prevPlotRow.quests,
          updatedAt: new Date()
        })
        .where(eq(campaignPlotStore.id, 'default'));
    } else {
      await db.delete(campaignPlotStore).where(eq(campaignPlotStore.id, 'default'));
    }

    if (createdPlayerId) {
      await db.delete(accounts).where(eq(accounts.id, createdPlayerId));
    }

    await app.close();
  });

  it('denies guest access to GET and PATCH /api/plot', async () => {
    const getRes = await app.inject({ method: 'GET', url: '/api/plot' });
    expect([401, 403]).toContain(getRes.statusCode);

    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/plot',
      payload: { sessions: [], quests: [] }
    });
    expect([401, 403]).toContain(patchRes.statusCode);
  });

  it('denies player access to GET and PATCH /api/plot', async () => {
    const getRes = await app.inject({
      method: 'GET',
      url: '/api/plot',
      headers: { cookie: playerCookie }
    });
    expect([401, 403]).toContain(getRes.statusCode);

    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/plot',
      headers: { cookie: playerCookie },
      payload: { sessions: [], quests: [] }
    });
    expect([401, 403]).toContain(patchRes.statusCode);
  });

  it('allows DM to GET and PATCH /api/plot and hides plot items from non-DM in /api/search', async () => {
    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/plot',
      headers: { cookie: dmCookie },
      payload: {
        sessions: [
          {
            id: testSessionId,
            number: 99,
            title: `Тайный ритуал ${secretToken}`,
            status: 'ready',
            oerthDate: '14 Готовень, 591 ОЛ',
            hook: 'Письмо от шпиона',
            goals: 'Найти культ',
            scenes: [
              {
                id: `${PREFIX}scn_1`,
                title: `Сцена засады ${secretToken}`,
                kind: 'combat',
                done: false,
                readAloud: 'Из тени выходят фигуры.',
                dmNotes: 'Бросок 1к20+5',
                encounterMonsters: [{ name: 'Гоблин', count: 3, cr: '1/4' }]
              }
            ],
            clues: [{ id: `${PREFIX}clue_1`, text: 'Красная печать', found: false }],
            npcs: 'Лорд Вест',
            loot: '50 зм',
            recap: '',
            updatedAt: new Date().toISOString()
          }
        ],
        sceneSets: [
          {
            id: testSceneSetId,
            title: `Набор засад ${secretToken}`,
            category: 'Дорога',
            description: 'Готовые дорожные сцены',
            scenes: [
              {
                id: `${PREFIX}set_scn_1`,
                title: `Сломанный мост ${secretToken}`,
                kind: 'explore',
                done: false,
                readAloud: 'Доски скрипят под ногами.',
                dmNotes: 'Акробатика СЛ 13',
                encounterMonsters: [{ name: 'Гоблин', count: 2, cr: '1/4' }]
              }
            ],
            updatedAt: new Date().toISOString()
          }
        ],
        quests: [
          {
            id: testQuestId,
            title: `Квест заговора ${secretToken}`,
            status: 'active',
            giver: 'Капитан стражи',
            location: 'Свободный Город',
            reward: '500 зм',
            oerthDate: '14 Готовень, 591 ОЛ',
            description: 'Раскрыть заговор',
            dmNotes: 'Секрет Мастера',
            updatedAt: new Date().toISOString()
          }
        ]
      }
    });
    expect(patchRes.statusCode).toBe(200);

    const dmGetRes = await app.inject({
      method: 'GET',
      url: '/api/plot',
      headers: { cookie: dmCookie }
    });
    expect(dmGetRes.statusCode).toBe(200);
    const dmGetBody = dmGetRes.json() as {
      plot: {
        sessions: Array<{ id: string }>;
        sceneSets: Array<{ id: string }>;
        quests: Array<{ id: string }>;
      };
    };
    expect(dmGetBody.plot.sessions.some((s) => s.id === testSessionId)).toBe(true);
    expect(dmGetBody.plot.sceneSets.some((s) => s.id === testSceneSetId)).toBe(true);
    expect(dmGetBody.plot.quests.some((q) => q.id === testQuestId)).toBe(true);

    // Guest search must NOT leak plot sessions, scene sets, or quests
    const guestSearch = await app.inject({
      method: 'GET',
      url: `/api/search?q=${encodeURIComponent(secretToken)}`
    });
    expect(guestSearch.statusCode).toBe(200);
    const guestItems = (guestSearch.json() as { items: Array<{ id: string; kind: string }> }).items;
    expect(guestItems.some((i) => i.id === testSessionId || i.id === testSceneSetId || i.id === testQuestId)).toBe(false);
    expect(guestItems.some((i) => i.kind === 'plot_session' || i.kind === 'plot_scene_set' || i.kind === 'plot_quest')).toBe(false);

    // Player search must NOT leak plot sessions, scene sets, or quests
    const playerSearch = await app.inject({
      method: 'GET',
      url: `/api/search?q=${encodeURIComponent(secretToken)}`,
      headers: { cookie: playerCookie }
    });
    expect(playerSearch.statusCode).toBe(200);
    const playerItems = (playerSearch.json() as { items: Array<{ id: string; kind: string }> }).items;
    expect(playerItems.some((i) => i.id === testSessionId || i.id === testSceneSetId || i.id === testQuestId)).toBe(false);

    // DM search MUST find plot session, scene set, and quest
    const dmSearch = await app.inject({
      method: 'GET',
      url: `/api/search?q=${encodeURIComponent(secretToken)}`,
      headers: { cookie: dmCookie }
    });
    expect(dmSearch.statusCode).toBe(200);
    const dmItems = (dmSearch.json() as { items: Array<{ id: string; kind: string }> }).items;
    expect(dmItems.some((i) => i.kind === 'plot_session' && i.id === testSessionId)).toBe(true);
    expect(dmItems.some((i) => i.kind === 'plot_scene_set' && i.id === testSceneSetId)).toBe(true);
    expect(dmItems.some((i) => i.kind === 'plot_quest' && i.id === testQuestId)).toBe(true);
  });
});
