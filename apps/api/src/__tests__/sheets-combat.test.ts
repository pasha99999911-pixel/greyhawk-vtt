import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, like } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../server.js';
import { db, sql } from '../db/index.js';
import { accounts, characterSheets, combatEncounters } from '../db/schema.js';
import { env } from '../env.js';
import { resolveAuthFromCookieHeader, ROOM_DM, ROOM_PUBLIC } from '../plugins/realtime.js';

const PREFIX = `shc_${Date.now().toString(36)}_`;

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) return '';
  return raw.split(';')[0] ?? '';
}

describe('Task 4: /api/sheets, /api/combat & Socket.IO realtime rooms', () => {
  let app: FastifyInstance;
  let dmCookie = '';
  let playerACookie = '';
  let playerAId = '';
  let playerBCookie = '';
  let playerBId = '';
  let prevCombat: typeof combatEncounters.$inferSelect | undefined;

  beforeAll(async () => {
    app = await buildServer();

    [prevCombat] = await db.select().from(combatEncounters).where(eq(combatEncounters.id, 'active')).limit(1);

    const dmRes = await app.inject({
      method: 'POST',
      url: '/api/auth/dm-login',
      payload: { password: env.DM_PASSWORD }
    });
    dmCookie = extractCookie(dmRes.headers['set-cookie']);

    const regA = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: `${PREFIX}laura`, password: 'password123', displayName: 'Лаура' }
    });
    playerACookie = extractCookie(regA.headers['set-cookie']);
    playerAId = regA.json().account.id;

    const regB = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: `${PREFIX}boris`, password: 'password123', displayName: 'Борис' }
    });
    playerBCookie = extractCookie(regB.headers['set-cookie']);
    playerBId = regB.json().account.id;
  });

  afterAll(async () => {
    await db.delete(characterSheets).where(like(characterSheets.id, `${PREFIX}%`));
    await db.delete(accounts).where(like(accounts.usernameLower, `${PREFIX.toLowerCase()}%`));
    if (prevCombat) {
      await db
        .update(combatEncounters)
        .set({
          round: prevCombat.round,
          activeTurnIdx: prevCombat.activeTurnIdx,
          combatants: prevCombat.combatants,
          diceLog: prevCombat.diceLog
        })
        .where(eq(combatEncounters.id, 'active'));
    }
    await app.close();
    await sql.end();
  });

  it('protects dmNotes from being read or overwritten by sheet owner and prevents spoofing accountId', async () => {
    const sheetId = `${PREFIX}sheet_a`;

    // Player A tries to spoof accountId = playerBId and inject dmNotes -> server ignores both!
    const createRes = await app.inject({
      method: 'POST',
      url: `/api/sheets/${sheetId}`,
      headers: { cookie: playerACookie },
      payload: {
        accountId: playerBId,
        dmNotes: 'ПОПЫТКА_ИНЪЕКЦИИ',
        isActiveForAccount: true,
        lss: {
          edition: '2024',
          data: {
            name: { value: 'Лаура Серебряный Клинок' },
            info: { charClass: { value: 'Воин' }, level: { value: 5 } },
            stats: { dex: { score: 16 } },
            vitality: { ac: { value: '15' }, shield: { value: true, mod: 2 }, 'hp-max': { value: 44 }, 'hp-current': { value: 40 } }
          }
        }
      }
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json().sheet;
    expect(created.accountId).toBe(playerAId);
    expect(created.dmNotes).toBeUndefined();
    expect(created.summary.ac).toBe(17);
    expect(created.summary.proficiency).toBe(3);
    expect(created.summary.hpMax).toBe(44);

    // DM attaches secret dmNotes to Player A's sheet
    const dmSave = await app.inject({
      method: 'POST',
      url: `/api/sheets/${sheetId}`,
      headers: { cookie: dmCookie },
      payload: {
        dmNotes: 'СЕКРЕТ_МАСТЕРА_О_ПЕРСОНАЖЕ'
      }
    });
    expect(dmSave.statusCode).toBe(200);
    expect(dmSave.json().sheet.dmNotes).toBe('СЕКРЕТ_МАСТЕРА_О_ПЕРСОНАЖЕ');

    // Player A updates own sheet and tries to wipe dmNotes -> dmNotes MUST survive in DB!
    const playerUpdate = await app.inject({
      method: 'POST',
      url: `/api/sheets/${sheetId}`,
      headers: { cookie: playerACookie },
      payload: {
        dmNotes: '',
        lss: {
          edition: '2024',
          data: {
            name: { value: 'Лаура Серебряный Клинок' },
            info: { charClass: { value: 'Воин' }, level: { value: 6 } },
            vitality: { 'hp-max': { value: 52 }, 'hp-current': { value: 52 } }
          }
        }
      }
    });
    expect(playerUpdate.statusCode).toBe(200);
    expect(playerUpdate.json().sheet.dmNotes).toBeUndefined();
    expect(playerUpdate.body).not.toContain('СЕКРЕТ_МАСТЕРА_О_ПЕРСОНАЖЕ');
    expect(playerUpdate.json().sheet.summary.level).toBe(6);

    // Verify DB still has DM's untouched dmNotes
    const dmCheck = await app.inject({
      method: 'GET',
      url: `/api/sheets/${sheetId}`,
      headers: { cookie: dmCookie }
    });
    expect(dmCheck.statusCode).toBe(200);
    expect(dmCheck.json().sheet.dmNotes).toBe('СЕКРЕТ_МАСТЕРА_О_ПЕРСОНАЖЕ');

    // Player B CANNOT overwrite Player A's sheet
    const crossEdit = await app.inject({
      method: 'POST',
      url: `/api/sheets/${sheetId}`,
      headers: { cookie: playerBCookie },
      payload: { lss: { data: { name: { value: 'Взломано' } } } }
    });
    expect(crossEdit.statusCode).toBe(403);
  });

  it('enforces viewOtherSheets (summary / none / full) and editOwnSheet=false', async () => {
    const sheetAId = `${PREFIX}sheet_a`;

    // Default viewOtherSheets for Player B is 'summary'
    const partySummary = await app.inject({
      method: 'GET',
      url: '/api/sheets/party',
      headers: { cookie: playerBCookie }
    });
    expect(partySummary.statusCode).toBe(200);
    expect(partySummary.body).not.toContain('СЕКРЕТ_МАСТЕРА_О_ПЕРСОНАЖЕ');
    const summaryA = partySummary.json().sheets.find((s: { id: string }) => s.id === sheetAId);
    expect(summaryA).toBeDefined();
    expect(summaryA.summary.level).toBe(6);
    expect(summaryA.lss).toBeUndefined();
    expect(summaryA.dmNotes).toBeUndefined();

    // Switch Player B to viewOtherSheets='none' & editOwnSheet=false
    await app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: dmCookie },
      payload: {
        action: 'update',
        id: playerBId,
        permissions: {
          tabs: { map: true, lore: true, mechanics: true, party: true, calendar: false, dice: false, sheet: true },
          capabilities: { editOwnSheet: false, viewOtherSheets: 'none', editPartyInventory: false }
        }
      }
    });

    const partyNone = await app.inject({
      method: 'GET',
      url: '/api/sheets/party',
      headers: { cookie: playerBCookie }
    });
    expect(partyNone.json().sheets.some((s: { id: string }) => s.id === sheetAId)).toBe(false);

    const directForbidden = await app.inject({
      method: 'GET',
      url: `/api/sheets/${sheetAId}`,
      headers: { cookie: playerBCookie }
    });
    expect(directForbidden.statusCode).toBe(403);

    // editOwnSheet=false blocks Player B from creating own sheet
    const lockedOwn = await app.inject({
      method: 'POST',
      url: `/api/sheets/${PREFIX}sheet_b_blocked`,
      headers: { cookie: playerBCookie },
      payload: { lss: { data: { name: { value: 'Запрещённый' } } } }
    });
    expect(lockedOwn.statusCode).toBe(403);

    // Switch Player B to viewOtherSheets='full'
    await app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: dmCookie },
      payload: {
        action: 'update',
        id: playerBId,
        permissions: {
          tabs: { map: true, lore: true, mechanics: true, party: true, calendar: false, dice: false, sheet: true },
          capabilities: { editOwnSheet: true, viewOtherSheets: 'full', editPartyInventory: false }
        }
      }
    });

    const partyFull = await app.inject({
      method: 'GET',
      url: '/api/sheets/party',
      headers: { cookie: playerBCookie }
    });
    const fullA = partyFull.json().sheets.find((s: { id: string }) => s.id === sheetAId);
    expect(fullA).toBeDefined();
    expect(fullA.lss).toBeDefined();
    expect(fullA.dmNotes).toBeUndefined();
    expect(partyFull.body).not.toContain('СЕКРЕТ_МАСТЕРА_О_ПЕРСОНАЖЕ');
  });

  it('handles /api/combat filtering, dice rolls persistence, and Socket.IO room auth', async () => {
    // Player cannot PATCH /api/combat
    const forbiddenCombat = await app.inject({
      method: 'PATCH',
      url: '/api/combat',
      headers: { cookie: playerACookie },
      payload: { round: 99 }
    });
    expect(forbiddenCombat.statusCode).toBe(403);

    // DM sets combatants (public + hidden)
    const dmCombatPatch = await app.inject({
      method: 'PATCH',
      url: '/api/combat',
      headers: { cookie: dmCookie },
      payload: {
        round: 3,
        activeTurnIdx: 1,
        combatants: [
          { id: 'c1', name: 'Гоблин', hp: 7, dmNotes: 'Трус, убежит при 2 ХП', hidden: false },
          { id: 'c2', name: 'Скрытый Убийца', hp: 50, hidden: true }
        ]
      }
    });
    expect(dmCombatPatch.statusCode).toBe(200);

    // Public dice roll by player (attempts secret=true -> server forces secret=false)
    const playerRoll = await app.inject({
      method: 'POST',
      url: '/api/combat/roll',
      headers: { cookie: playerACookie },
      payload: { formula: '1d20+5', label: 'Атака мечом', secret: true }
    });
    expect(playerRoll.statusCode).toBe(201);
    expect(playerRoll.json().entry.secret).toBe(false);
    expect(playerRoll.json().entry.total).toBeGreaterThanOrEqual(6);
    expect(playerRoll.json().entry.total).toBeLessThanOrEqual(25);

    // Secret dice roll by DM
    const dmRoll = await app.inject({
      method: 'POST',
      url: '/api/combat/roll',
      headers: { cookie: dmCookie },
      payload: { formula: '1d20+8', label: 'Скрытность убийцы', secret: true }
    });
    expect(dmRoll.statusCode).toBe(201);
    expect(dmRoll.json().entry.secret).toBe(true);

    // Player GET /api/combat sees only public combatant (no dmNotes) and no secret roll
    const playerCombat = await app.inject({
      method: 'GET',
      url: '/api/combat',
      headers: { cookie: playerACookie }
    });
    expect(playerCombat.statusCode).toBe(200);
    expect(playerCombat.body).not.toContain('Скрытый Убийца');
    expect(playerCombat.body).not.toContain('Трус, убежит');
    expect(playerCombat.body).not.toContain('Скрытность убийцы');
    expect(playerCombat.json().combat.combatants).toHaveLength(1);
    expect(playerCombat.json().combat.combatants[0].dmNotes).toBeUndefined();

    // DM GET /api/combat sees both combatants and secret roll
    const dmCombat = await app.inject({
      method: 'GET',
      url: '/api/combat',
      headers: { cookie: dmCookie }
    });
    expect(dmCombat.json().combat.combatants).toHaveLength(2);
    expect(dmCombat.json().combat.diceLog.some((e: { label?: string; secret?: boolean }) => e.label === 'Скрытность убийцы' && e.secret === true)).toBe(true);

    // Socket.IO cookie auth resolver verifies DM vs Player vs Guest
    const dmWsAuth = await resolveAuthFromCookieHeader(dmCookie);
    expect(dmWsAuth.role).toBe('dm');
    expect(dmWsAuth.isDm).toBe(true);

    const playerWsAuth = await resolveAuthFromCookieHeader(playerACookie);
    expect(playerWsAuth.role).toBe('player');
    expect(playerWsAuth.isDm).toBe(false);
    expect(playerWsAuth.account?.id).toBe(playerAId);

    const guestWsAuth = await resolveAuthFromCookieHeader(undefined);
    expect(guestWsAuth.role).toBe('guest');
    expect(guestWsAuth.isDm).toBe(false);

    // Realtime rooms are configured on Socket.IO instance
    expect(ROOM_PUBLIC).toBe('campaign:public');
    expect(ROOM_DM).toBe('campaign:dm');
    expect(app.realtime.io).toBeDefined();
  });
});
