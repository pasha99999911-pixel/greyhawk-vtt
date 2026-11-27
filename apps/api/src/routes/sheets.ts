import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { and, desc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import {
  buildSummarySnapshot,
  createBlankCharacter,
  wrapSingleLssDoc,
  type CharacterRecord,
  type LssCharacterDoc,
  type SheetSummary
} from '@greyhawk/shared';
import { db } from '../db/index.js';
import { accounts, characterSheets } from '../db/schema.js';
import { requireAuthenticated } from '../plugins/auth-guard.js';

const SaveSheetSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  accountId: z.string().trim().min(1).max(120).optional(),
  isActiveForAccount: z.boolean().optional(),
  dmNotes: z.string().optional(),
  lss: z.unknown().optional()
});

interface SheetDtoBase {
  id: string;
  accountId: string;
  isActiveForAccount: boolean;
  summary: SheetSummary;
  updatedAt: string;
}

interface FullSheetDto extends SheetDtoBase {
  lss: LssCharacterDoc;
  dmNotes?: string;
}

function toFullSheetDto(row: typeof characterSheets.$inferSelect, isDm: boolean): FullSheetDto {
  const dto: FullSheetDto = {
    id: row.id,
    accountId: row.accountId,
    isActiveForAccount: row.isActiveForAccount,
    summary: row.summary as SheetSummary,
    lss: row.lss as LssCharacterDoc,
    updatedAt: row.updatedAt.toISOString()
  };
  if (isDm) {
    dto.dmNotes = row.dmNotes;
  }
  return dto;
}

function toSummarySheetDto(row: typeof characterSheets.$inferSelect): SheetDtoBase {
  return {
    id: row.id,
    accountId: row.accountId,
    isActiveForAccount: row.isActiveForAccount,
    summary: row.summary as SheetSummary,
    updatedAt: row.updatedAt.toISOString()
  };
}

function normalizeLssAndSummary(sheetId: string, rawLss: unknown, fallbackLss?: LssCharacterDoc): {
  lss: LssCharacterDoc;
  summary: SheetSummary;
  updatedAt: Date;
} {
  const now = new Date();
  let record: CharacterRecord;
  if (rawLss !== undefined && rawLss !== null) {
    record = wrapSingleLssDoc(rawLss);
  } else if (fallbackLss) {
    record = wrapSingleLssDoc({ lss: fallbackLss });
  } else {
    record = createBlankCharacter({ id: sheetId });
  }
  record.id = sheetId;
  record.updatedAt = now.toISOString();
  const summary = buildSummarySnapshot(record);
  return {
    lss: record.lss,
    summary,
    updatedAt: now
  };
}

export const sheetsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/sheets/own', async (request, reply) => {
    if (!requireAuthenticated(request, reply)) return;
    if (!request.auth.account) {
      // DM logged in with DM password only (no linked account)
      const rows = await db
        .select()
        .from(characterSheets)
        .orderBy(desc(characterSheets.isActiveForAccount), desc(characterSheets.updatedAt));
      return { sheets: rows.map((r) => toFullSheetDto(r, true)) };
    }

    const rows = await db
      .select()
      .from(characterSheets)
      .where(eq(characterSheets.accountId, request.auth.account.id))
      .orderBy(desc(characterSheets.isActiveForAccount), desc(characterSheets.updatedAt));

    return { sheets: rows.map((r) => toFullSheetDto(r, request.auth.isDm)) };
  });

  fastify.get('/api/sheets/party', async (request, reply) => {
    if (!requireAuthenticated(request, reply)) return;

    const allRows = await db
      .select()
      .from(characterSheets)
      .orderBy(desc(characterSheets.isActiveForAccount), desc(characterSheets.updatedAt));

    if (request.auth.isDm) {
      return {
        viewMode: 'dm',
        sheets: allRows.map((r) => toFullSheetDto(r, true))
      };
    }

    const viewer = request.auth.account!;
    const viewMode = viewer.permissions.capabilities.viewOtherSheets;

    const sheets: Array<FullSheetDto | SheetDtoBase> = [];
    for (const row of allRows) {
      if (row.accountId === viewer.id) {
        sheets.push(toFullSheetDto(row, false));
      } else if (viewMode === 'full') {
        sheets.push(toFullSheetDto(row, false));
      } else if (viewMode === 'summary') {
        sheets.push(toSummarySheetDto(row));
      }
      // viewMode === 'none' -> omit other players' sheets completely
    }

    return { viewMode, sheets };
  });

  fastify.get('/api/sheets/:id', async (request, reply) => {
    if (!requireAuthenticated(request, reply)) return;
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(characterSheets).where(eq(characterSheets.id, id)).limit(1);
    if (!row) {
      return reply.code(404).send({ error: 'Лист персонажа не найден' });
    }

    if (request.auth.isDm) {
      return { sheet: toFullSheetDto(row, true) };
    }

    const viewer = request.auth.account!;
    if (row.accountId === viewer.id) {
      return { sheet: toFullSheetDto(row, false) };
    }

    const viewMode = viewer.permissions.capabilities.viewOtherSheets;
    if (viewMode === 'full') {
      return { sheet: toFullSheetDto(row, false) };
    }
    if (viewMode === 'summary') {
      return { sheet: toSummarySheetDto(row) };
    }

    return reply.code(403).send({ error: 'Нет доступа к просмотру чужого листа персонажа' });
  });

  fastify.post('/api/sheets', async (request, reply) => {
    if (!requireAuthenticated(request, reply)) return;
    const parsed = SaveSheetSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные листа' });
    }

    const body = parsed.data;
    const isDm = request.auth.isDm;
    let ownerId: string;

    if (isDm) {
      ownerId = body.accountId || request.auth.account?.id || '';
      if (!ownerId) {
        return reply.code(400).send({ error: 'Укажите accountId владельца листа' });
      }
      const [acc] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, ownerId)).limit(1);
      if (!acc) {
        return reply.code(400).send({ error: 'Указанный аккаунт не найден' });
      }
    } else {
      const viewer = request.auth.account!;
      if (viewer.permissions.capabilities.editOwnSheet === false) {
        return reply.code(403).send({ error: 'Редактирование собственного листа запрещено Мастером' });
      }
      ownerId = viewer.id;
    }

    const id = body.id || `char_${Date.now()}_${randomBytes(3).toString('hex')}`;
    const [dup] = await db.select({ id: characterSheets.id }).from(characterSheets).where(eq(characterSheets.id, id)).limit(1);
    if (dup) {
      return reply.code(409).send({ error: 'Лист с таким ID уже существует' });
    }

    let normalized: ReturnType<typeof normalizeLssAndSummary>;
    try {
      normalized = normalizeLssAndSummary(id, body.lss);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : 'Некорректный формат LSS' });
    }

    const setActive = Boolean(body.isActiveForAccount);
    if (setActive) {
      await db
        .update(characterSheets)
        .set({ isActiveForAccount: false })
        .where(eq(characterSheets.accountId, ownerId));
    }

    const [created] = await db
      .insert(characterSheets)
      .values({
        id,
        accountId: ownerId,
        isActiveForAccount: setActive,
        dmNotes: isDm ? (body.dmNotes ?? '') : '',
        summary: normalized.summary,
        lss: normalized.lss,
        updatedAt: normalized.updatedAt
      })
      .returning();

    const detailPayload = {
      id: created.id,
      accountId: created.accountId,
      summary: created.summary,
      updatedAt: created.updatedAt.toISOString()
    };
    fastify.realtime?.emitDm('sheet:updated', detailPayload);
    fastify.realtime?.emitAccount(created.accountId, 'sheet:updated', detailPayload);
    fastify.realtime?.emitPublic('sheet:updated', {
      id: created.id,
      updatedAt: created.updatedAt.toISOString()
    });

    return reply.code(201).send({
      ok: true,
      sheet: toFullSheetDto(created, isDm)
    });
  });

  fastify.post('/api/sheets/:id', async (request, reply) => {
    if (!requireAuthenticated(request, reply)) return;
    const { id } = request.params as { id: string };
    const parsed = SaveSheetSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Некорректные данные листа' });
    }

    const body = parsed.data;
    const isDm = request.auth.isDm;
    const [existing] = await db.select().from(characterSheets).where(eq(characterSheets.id, id)).limit(1);

    if (existing) {
      if (!isDm) {
        const viewer = request.auth.account!;
        if (existing.accountId !== viewer.id) {
          return reply.code(403).send({ error: 'Нельзя изменять чужой лист персонажа' });
        }
        if (viewer.permissions.capabilities.editOwnSheet === false) {
          return reply.code(403).send({ error: 'Редактирование собственного листа запрещено Мастером' });
        }
      }

      let nextOwnerId = existing.accountId;
      if (isDm && body.accountId && body.accountId !== existing.accountId) {
        const [acc] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, body.accountId)).limit(1);
        if (!acc) {
          return reply.code(400).send({ error: 'Указанный аккаунт не найден' });
        }
        nextOwnerId = acc.id;
      }

      let normalized: ReturnType<typeof normalizeLssAndSummary>;
      try {
        normalized = normalizeLssAndSummary(id, body.lss, existing.lss as LssCharacterDoc);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Некорректный формат LSS' });
      }

      const nextActive = body.isActiveForAccount ?? existing.isActiveForAccount;
      if (nextActive) {
        await db
          .update(characterSheets)
          .set({ isActiveForAccount: false })
          .where(and(eq(characterSheets.accountId, nextOwnerId), ne(characterSheets.id, id)));
      }

      // CRITICAL SECURITY: Non-DM players NEVER overwrite existing.dmNotes
      const nextDmNotes = isDm && body.dmNotes !== undefined ? body.dmNotes : existing.dmNotes;

      const [updated] = await db
        .update(characterSheets)
        .set({
          accountId: nextOwnerId,
          isActiveForAccount: nextActive,
          dmNotes: nextDmNotes,
          summary: normalized.summary,
          lss: normalized.lss,
          updatedAt: normalized.updatedAt
        })
        .where(eq(characterSheets.id, id))
        .returning();

      const detailPayload = {
        id: updated.id,
        accountId: updated.accountId,
        summary: updated.summary,
        updatedAt: updated.updatedAt.toISOString()
      };
      fastify.realtime?.emitDm('sheet:updated', detailPayload);
      fastify.realtime?.emitAccount(updated.accountId, 'sheet:updated', detailPayload);
      fastify.realtime?.emitPublic('sheet:updated', {
        id: updated.id,
        updatedAt: updated.updatedAt.toISOString()
      });

      return {
        ok: true,
        sheet: toFullSheetDto(updated, isDm)
      };
    }

    // Upsert new sheet with explicit :id
    let ownerId: string;
    if (isDm) {
      ownerId = body.accountId || request.auth.account?.id || '';
      if (!ownerId) {
        return reply.code(400).send({ error: 'Укажите accountId владельца листа' });
      }
      const [acc] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, ownerId)).limit(1);
      if (!acc) {
        return reply.code(400).send({ error: 'Указанный аккаунт не найден' });
      }
    } else {
      const viewer = request.auth.account!;
      if (viewer.permissions.capabilities.editOwnSheet === false) {
        return reply.code(403).send({ error: 'Редактирование собственного листа запрещено Мастером' });
      }
      ownerId = viewer.id;
    }

    let normalized: ReturnType<typeof normalizeLssAndSummary>;
    try {
      normalized = normalizeLssAndSummary(id, body.lss);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : 'Некорректный формат LSS' });
    }

    const setActive = Boolean(body.isActiveForAccount);
    if (setActive) {
      await db
        .update(characterSheets)
        .set({ isActiveForAccount: false })
        .where(eq(characterSheets.accountId, ownerId));
    }

    const [created] = await db
      .insert(characterSheets)
      .values({
        id,
        accountId: ownerId,
        isActiveForAccount: setActive,
        dmNotes: isDm ? (body.dmNotes ?? '') : '',
        summary: normalized.summary,
        lss: normalized.lss,
        updatedAt: normalized.updatedAt
      })
      .returning();

    const detailPayload = {
      id: created.id,
      accountId: created.accountId,
      summary: created.summary,
      updatedAt: created.updatedAt.toISOString()
    };
    fastify.realtime?.emitDm('sheet:updated', detailPayload);
    fastify.realtime?.emitAccount(created.accountId, 'sheet:updated', detailPayload);
    fastify.realtime?.emitPublic('sheet:updated', {
      id: created.id,
      updatedAt: created.updatedAt.toISOString()
    });

    return reply.code(201).send({
      ok: true,
      sheet: toFullSheetDto(created, isDm)
    });
  });

  fastify.delete('/api/sheets/:id', async (request, reply) => {
    if (!requireAuthenticated(request, reply)) return;
    const { id } = request.params as { id: string };
    const [existing] = await db.select().from(characterSheets).where(eq(characterSheets.id, id)).limit(1);
    if (!existing) {
      return reply.code(404).send({ error: 'Лист персонажа не найден' });
    }

    if (!request.auth.isDm) {
      const viewer = request.auth.account!;
      if (existing.accountId !== viewer.id || viewer.permissions.capabilities.editOwnSheet === false) {
        return reply.code(403).send({ error: 'Нет прав на удаление этого листа' });
      }
    }

    await db.delete(characterSheets).where(eq(characterSheets.id, id));
    fastify.realtime?.emitPublic('sheet:deleted', { id, accountId: existing.accountId });
    return { ok: true, id };
  });
};
