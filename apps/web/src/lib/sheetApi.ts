import type { LssCharacterDoc, SheetSummary } from '@greyhawk/shared';
import { apiFetch } from './api';

export interface SheetSummaryDto {
  id: string;
  accountId: string;
  isActiveForAccount: boolean;
  summary: SheetSummary;
  updatedAt: string;
}

export interface FullSheetDto extends SheetSummaryDto {
  lss: LssCharacterDoc;
  dmNotes?: string;
}

export function isFullSheetDto(sheet: SheetSummaryDto | FullSheetDto): sheet is FullSheetDto {
  return 'lss' in sheet && Boolean(sheet.lss);
}

export interface OwnSheetsResponse {
  sheets: FullSheetDto[];
}

export interface PartySheetsResponse {
  viewMode: 'dm' | 'full' | 'summary' | 'none';
  sheets: Array<FullSheetDto | SheetSummaryDto>;
}

export interface SaveSheetPayload {
  id?: string;
  accountId?: string;
  isActiveForAccount?: boolean;
  dmNotes?: string;
  lss?: LssCharacterDoc;
}

export interface SaveSheetResponse {
  ok: boolean;
  sheet: FullSheetDto;
}

export interface UploadPortraitResponse {
  ok: boolean;
  filename: string;
  url: string;
  mimeType: string;
  size: number;
}

export async function fetchOwnSheets(): Promise<FullSheetDto[]> {
  const res = await apiFetch<OwnSheetsResponse>('/api/sheets/own');
  return Array.isArray(res.sheets) ? res.sheets : [];
}

export async function fetchPartySheets(): Promise<PartySheetsResponse> {
  return apiFetch<PartySheetsResponse>('/api/sheets/party');
}

export async function fetchSheetById(id: string): Promise<FullSheetDto | SheetSummaryDto> {
  const res = await apiFetch<{ sheet: FullSheetDto | SheetSummaryDto }>(
    `/api/sheets/${encodeURIComponent(id)}`
  );
  return res.sheet;
}

export async function createSheetApi(payload: SaveSheetPayload): Promise<FullSheetDto> {
  const res = await apiFetch<SaveSheetResponse>('/api/sheets', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  return res.sheet;
}

export async function saveSheetApi(id: string, payload: SaveSheetPayload): Promise<FullSheetDto> {
  const res = await apiFetch<SaveSheetResponse>(`/api/sheets/${encodeURIComponent(id)}`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  return res.sheet;
}

export async function deleteSheetApi(id: string): Promise<void> {
  await apiFetch<{ ok: boolean; id: string }>(`/api/sheets/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

export async function uploadPortraitApi(file: File): Promise<UploadPortraitResponse> {
  const form = new FormData();
  form.append('file', file);
  return apiFetch<UploadPortraitResponse>('/api/uploads', {
    method: 'POST',
    body: form
  });
}
