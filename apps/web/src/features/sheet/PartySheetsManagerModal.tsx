import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cloneDeep } from '@greyhawk/shared';
import {
  Crown,
  ExternalLink,
  Heart,
  Minus,
  Plus,
  Save,
  Shield,
  Users,
  X
} from 'lucide-react';
import { useAccountsQuery, useEffectiveViewer } from '../../hooks/useAuth';
import {
  fetchPartySheets,
  isFullSheetDto,
  saveSheetApi,
  type FullSheetDto
} from '../../lib/sheetApi';
import { useUiStore } from '../../stores/uiStore';

interface PartySheetsManagerModalProps {
  open: boolean;
  onClose: () => void;
  onSelectSheet?: (sheetId: string) => void;
}

export function PartySheetsManagerModal({
  open,
  onClose,
  onSelectSheet
}: PartySheetsManagerModalProps) {
  const { isDm, viewer } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const showToast = useUiStore((s) => s.showToast);

  const [dmNotesDrafts, setDmNotesDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const partyQuery = useQuery({
    queryKey: ['sheets', 'party', viewer?.id ?? (isDm ? 'dm' : 'guest')],
    queryFn: fetchPartySheets,
    enabled: open,
    staleTime: 10_000
  });

  const accountsQuery = useAccountsQuery(open && isDm);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!isDm || !partyQuery.data) return;
    const next: Record<string, string> = {};
    for (const sh of partyQuery.data.sheets) {
      if (isFullSheetDto(sh)) {
        next[sh.id] = sh.dmNotes ?? '';
      }
    }
    setDmNotesDrafts((prev) => ({ ...next, ...prev }));
  }, [isDm, partyQuery.data]);

  if (!open) return null;

  const accountsById = new Map(
    (accountsQuery.data?.accounts ?? []).map((acc) => [acc.id, acc])
  );
  const viewMode = partyQuery.data?.viewMode ?? (isDm ? 'dm' : 'none');
  const sheets = partyQuery.data?.sheets ?? [];

  const handleStepHp = async (sheet: FullSheetDto, delta: number) => {
    if (!isDm) return;
    setBusyId(sheet.id);
    try {
      const nextLss = cloneDeep(sheet.lss);
      const vit = nextLss.data.vitality;
      const maxHp = Math.max(1, sheet.summary.hpMax || Number(vit['hp-max']?.value) || 1);
      const curHp = Number(vit['hp-current']?.value ?? sheet.summary.hpCurrent) || 0;
      let curTemp = Math.max(0, Number(vit['hp-temp']?.value ?? sheet.summary.hpTemp) || 0);
      let nextHp = curHp;

      if (delta < 0) {
        let dmg = Math.abs(delta);
        const absorbed = Math.min(curTemp, dmg);
        curTemp -= absorbed;
        dmg -= absorbed;
        nextHp = Math.max(0, curHp - dmg);
      } else {
        nextHp = Math.min(maxHp, curHp + delta);
      }

      vit['hp-current'] = { value: nextHp };
      vit['hp-temp'] = { value: curTemp };

      await saveSheetApi(sheet.id, { lss: nextLss });
      await queryClient.invalidateQueries({ queryKey: ['sheets'] });
      showToast(`${sheet.summary.name}: ХП ${nextHp}/${maxHp}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка обновления ХП', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveDmNotes = async (sheet: FullSheetDto) => {
    if (!isDm) return;
    setBusyId(sheet.id);
    try {
      const notes = dmNotesDrafts[sheet.id] ?? sheet.dmNotes ?? '';
      await saveSheetApi(sheet.id, { dmNotes: notes, lss: sheet.lss });
      await queryClient.invalidateQueries({ queryKey: ['sheets'] });
      showToast(`Заметки Мастера сохранены (${sheet.summary.name})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения заметок', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenSheet = (sheetId: string) => {
    try {
      localStorage.setItem('greyhawk_last_sheet_id', sheetId);
    } catch {
      // ignore
    }
    onSelectSheet?.(sheetId);
    setActiveTab('sheet');
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-dialog"
        style={{ width: 'min(820px, 100%)' }}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title">
            <Users size={20} />
            {isDm ? 'Листы партии (Панель Мастера)' : 'Листы партии'}
          </h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>

        <div className="sheet-modal-stack">
          {partyQuery.isLoading ? (
            <p className="sheet-muted">Загрузка листов партии...</p>
          ) : !isDm && viewMode === 'none' ? (
            <p className="sheet-muted">
              Мастер ограничил просмотр чужих листов персонажей для вашей роли.
            </p>
          ) : sheets.length === 0 ? (
            <p className="sheet-muted">В кампании пока нет сохранённых листов персонажей.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '66vh', overflowY: 'auto' }}>
              {sheets.map((sh) => {
                const full = isFullSheetDto(sh) ? sh : null;
                const owner = accountsById.get(sh.accountId);
                const isOwn = viewer && sh.accountId === viewer.id;
                const canOpenFull = Boolean(full && (isDm || isOwn || viewMode === 'full'));
                const s = sh.summary;

                return (
                  <div
                    key={sh.id}
                    className="sheet-rest-card"
                    style={{ gap: '8px' }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '1rem' }}>{s.name || 'Без имени'}</strong>
                        <span className="badge">
                          {s.charClass || 'Класс'} {s.level} ур.
                        </span>
                        {owner && (
                          <span className="badge badge-player">
                            {owner.displayName} (@{owner.username})
                          </span>
                        )}
                        {sh.isActiveForAccount && <span className="badge">Активный</span>}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span className="badge">
                          <Shield size={12} /> КД {s.ac}
                        </span>
                        <span className="badge badge-player">
                          <Heart size={12} /> {s.hpCurrent}/{s.hpMax}
                          {s.hpTemp > 0 ? ` (+${s.hpTemp})` : ''}
                        </span>
                        <span className="badge">Иниц. {s.initiative >= 0 ? `+${s.initiative}` : s.initiative}</span>
                        <span className="badge">П.Воспр. {s.passivePerception}</span>

                        {isDm && full && (
                          <span style={{ display: 'inline-flex', gap: '3px' }}>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={busyId === sh.id}
                              onClick={() => void handleStepHp(full, -5)}
                              title="Нанести 5 урона"
                            >
                              -5
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busyId === sh.id}
                              onClick={() => void handleStepHp(full, -1)}
                              title="-1 ХП"
                            >
                              <Minus size={12} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busyId === sh.id}
                              onClick={() => void handleStepHp(full, 1)}
                              title="+1 ХП"
                            >
                              <Plus size={12} />
                            </button>
                          </span>
                        )}

                        {canOpenFull && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleOpenSheet(sh.id)}
                          >
                            <ExternalLink size={13} />
                            Открыть лист
                          </button>
                        )}
                      </div>
                    </div>

                    {s.conditions.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {s.conditions.map((cond) => (
                          <span key={cond} className="badge badge-dm">
                            {cond}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Strictly DM-only private notes column */}
                    {isDm && full && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingTop: '6px', borderTop: '1px dashed var(--border-color)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-gold)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                            <Crown size={13} /> Приватные заметки Мастера (скрыты от игроков)
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busyId === sh.id}
                            onClick={() => void handleSaveDmNotes(full)}
                          >
                            <Save size={12} />
                            Сохранить заметку
                          </button>
                        </div>
                        <textarea
                          className="input"
                          rows={2}
                          value={dmNotesDrafts[sh.id] ?? full.dmNotes ?? ''}
                          placeholder="Секреты персонажа, скрытые эффекты, сюжетные крючки..."
                          onChange={(e) =>
                            setDmNotesDrafts((prev) => ({ ...prev, [sh.id]: e.target.value }))
                          }
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
