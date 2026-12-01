import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CombatStateDto, MonsterDto } from '@greyhawk/shared';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileJson,
  Plus,
  Search,
  Shield,
  Skull,
  Swords,
  Trash2,
  X
} from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { useSpellIndex } from '../../hooks/useSpellIndex';
import { apiFetch } from '../../lib/api';
import { buildQueryString, rollDiceViaApi, type MonstersListResponse } from '../../lib/compendiumApi';
import { FormattedDiceText } from '../../lib/formatters';
import { useUiStore } from '../../stores/uiStore';

const PAGE_SIZE = 60;

const MONSTER_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'aberration', label: 'Аберрация' },
  { value: 'beast', label: 'Зверь' },
  { value: 'giant', label: 'Великан' },
  { value: 'humanoid', label: 'Гуманоид' },
  { value: 'dragon', label: 'Дракон' },
  { value: 'fiend', label: 'Исчадие' },
  { value: 'construct', label: 'Конструкт' },
  { value: 'celestial', label: 'Небожитель' },
  { value: 'undead', label: 'Нежить' },
  { value: 'plant', label: 'Растение' },
  { value: 'ooze', label: 'Слизь' },
  { value: 'fey', label: 'Фея' },
  { value: 'monstrosity', label: 'Чудовище' },
  { value: 'elemental', label: 'Элементаль' }
];

const MONSTER_CR_OPTIONS: string[] = [
  '0', '1/8', '1/4', '1/2',
  '1', '2', '3', '4', '5', '6', '7', '8', '9', '10',
  '11', '12', '13', '14', '15', '16', '17', '18', '19', '20',
  '21', '22', '23', '24', '25', '26', '27', '28', '29', '30', '35',
  'Скалируемый (8–14)', '?'
];

const MONSTER_TYPE_MAP_RU: Record<string, string> = {
  aberration: 'Аберрация',
  beast: 'Зверь',
  celestial: 'Небожитель',
  construct: 'Конструкт',
  dragon: 'Дракон',
  elemental: 'Элементаль',
  fey: 'Фея',
  fiend: 'Исчадие',
  giant: 'Великан',
  humanoid: 'Гуманоид',
  monstrosity: 'Чудовище',
  ooze: 'Слизь',
  plant: 'Растение',
  undead: 'Нежить'
};

const MONSTER_SIZE_MAP_RU: Record<string, string> = {
  tiny: 'Крошечный',
  small: 'Маленький',
  medium: 'Средний',
  large: 'Большой',
  huge: 'Огромный',
  gargantuan: 'Громадный'
};

function translateMonsterType(raw: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return 'Существо';
  const low = clean.toLowerCase();
  if (MONSTER_TYPE_MAP_RU[low]) return MONSTER_TYPE_MAP_RU[low];
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function normalizeMonsterTypeValue(raw: string): string {
  const low = String(raw || '').trim().toLowerCase();
  if (MONSTER_TYPE_MAP_RU[low]) return low;
  const hit = Object.entries(MONSTER_TYPE_MAP_RU).find(([, ru]) => ru.toLowerCase() === low);
  return hit ? hit[0] : 'humanoid';
}

function translateMonsterSize(raw: unknown): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  return MONSTER_SIZE_MAP_RU[clean.toLowerCase()] ?? clean;
}

function formatMonsterFolder(raw: string): string {
  return String(raw || '').replace(/\(CR\s+/gi, '(КО ').replace(/\bCR\s+/g, 'КО ');
}

const ABILITY_KEYS = [
  { key: 'str', label: 'СИЛ' },
  { key: 'dex', label: 'ЛОВ' },
  { key: 'con', label: 'ТЕЛ' },
  { key: 'int', label: 'ИНТ' },
  { key: 'wis', label: 'МДР' },
  { key: 'cha', label: 'ХАР' }
] as const;

function formatMod(score: unknown): string {
  const num = Number(score);
  if (!Number.isFinite(num)) return '+0';
  const mod = Math.floor((num - 10) / 2);
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

function renderAbilityBlocks(
  blocks: unknown,
  monsterName: string,
  spellIndex: Map<string, string>,
  onRoll: (formula: string, label?: string) => void,
  onSpellClick: (name: string) => void
) {
  if (!Array.isArray(blocks) || blocks.length === 0) return null;
  return blocks.map((entry, idx) => {
    if (!entry || typeof entry !== 'object') return null;
    const obj = entry as Record<string, unknown>;
    const title = String(obj.name || obj.title || `Способность ${idx + 1}`);
    const text = String(obj.desc || obj.description || obj.text || '');
    return (
      <div key={`${title}-${idx}`} style={{ marginBottom: '8px', fontSize: '0.92rem', lineHeight: 1.5 }}>
        <strong>{title}. </strong>
        <FormattedDiceText
          text={text}
          labelPrefix={`${monsterName}: ${title}`}
          spellIndex={spellIndex}
          onRoll={onRoll}
          onSpellClick={onSpellClick}
        />
      </div>
    );
  });
}

export function BestiaryView() {
  const { isDm } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const { spellIndex } = useSpellIndex();

  const selectedGlobalId = useUiStore((s) => s.selectedBestiaryMonsterId);
  const setSelectedGlobalId = useUiStore((s) => s.setSelectedBestiaryMonsterId);
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const showToast = useUiStore((s) => s.showToast);

  const [q, setQ] = useState('');
  const [folder, setFolder] = useState('');
  const [cr, setCr] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [hordeFilter, setHordeFilter] = useState<'all' | 'true' | 'false'>('all');
  const [offset, setOffset] = useState(0);
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');

  // DM Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formNameEn, setFormNameEn] = useState('');
  const [formCr, setFormCr] = useState('1');
  const [formType, setFormType] = useState('humanoid');
  const [formFolder, setFormFolder] = useState('');
  const [formIsHorde, setFormIsHorde] = useState(false);
  const [formAc, setFormAc] = useState('12');
  const [formHp, setFormHp] = useState('22');
  const [formNotes, setFormNotes] = useState('');
  const [aiJsonText, setAiJsonText] = useState('');

  const listQuery = useQuery({
    queryKey: ['compendium', 'monsters', { q, folder, cr, typeFilter, hordeFilter, offset }],
    queryFn: () =>
      apiFetch<MonstersListResponse>(
        `/api/compendium/monsters${buildQueryString({
          q: q.trim(),
          folder,
          cr: cr.trim(),
          type: typeFilter.trim(),
          isHorde: hordeFilter === 'all' ? undefined : hordeFilter,
          limit: PAGE_SIZE,
          offset
        })}`
      ),
    staleTime: 30_000
  });

  const singleMonsterQuery = useQuery({
    queryKey: ['compendium', 'monsters', 'detail', selectedGlobalId],
    queryFn: () => apiFetch<{ item: MonsterDto }>(`/api/compendium/monsters/${encodeURIComponent(selectedGlobalId!)}`),
    enabled: Boolean(selectedGlobalId && !listQuery.data?.items.some((m) => m.id === selectedGlobalId)),
    staleTime: 30_000
  });

  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const folders = listQuery.data?.folders ?? [];

  const activeMonster: MonsterDto | null =
    items.find((m) => m.id === selectedGlobalId) ??
    singleMonsterQuery.data?.item ??
    items[0] ??
    null;

  useEffect(() => {
    if (!selectedGlobalId && items.length > 0) {
      setSelectedGlobalId(items[0].id);
    }
  }, [items, selectedGlobalId, setSelectedGlobalId]);

  const handleFilterChange = (setter: (v: string) => void, value: string) => {
    setter(value);
    setOffset(0);
  };

  const handleRoll = async (formula: string, label?: string) => {
    try {
      const entry = await rollDiceViaApi(formula, label);
      showToast(`${entry.label || entry.formula}: ${entry.total} [${entry.rolls.join(', ')}]`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка броска', 'err');
    }
  };

  const addToCombatMutation = useMutation({
    mutationFn: async (monster: MonsterDto) => {
      const current = await apiFetch<{ combat: CombatStateDto }>('/api/combat');
      const hpVal = Number(monster.data.hp) || 10;
      const acVal = Number(monster.data.ac) || 10;
      const dexMod = monster.data.stats && typeof monster.data.stats === 'object'
        ? Math.floor(((Number((monster.data.stats as Record<string, unknown>).dex) || 10) - 10) / 2)
        : 0;
      const initRoll = Math.floor(Math.random() * 20) + 1 + dexMod;

      const newCombatant = {
        id: `cmb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: monster.name,
        hp: hpVal,
        maxHp: hpVal,
        tempHp: 0,
        ac: acVal,
        initiative: initRoll,
        isPlayer: false,
        isHorde: monster.isHorde,
        monsterId: monster.id,
        cr: monster.cr,
        dexMod,
        defenses: {
          dr: typeof monster.data.dr === 'string' ? monster.data.dr : undefined,
          di: typeof monster.data.di === 'string' ? monster.data.di : undefined,
          dv: typeof monster.data.dv === 'string' ? monster.data.dv : undefined,
          ci: typeof monster.data.ci === 'string' ? monster.data.ci : undefined
        },
        conditions: []
      };

      await apiFetch('/api/combat', {
        method: 'PATCH',
        body: JSON.stringify({
          combatants: [...current.combat.combatants, newCombatant]
        })
      });
      return newCombatant;
    },
    onSuccess: (added) => {
      void queryClient.invalidateQueries({ queryKey: ['combat'] });
      showToast(`«${added.name}» добавлен в трекер боя (иниц. ${added.initiative})`);
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Не удалось добавить в бой', 'err');
    }
  });

  const saveMonsterMutation = useMutation({
    mutationFn: async () => {
      const dataPatch: Record<string, unknown> = {
        ac: Number(formAc) || 10,
        hp: Number(formHp) || 10
      };
      if (formNotes.trim()) {
        dataPatch.traits = [{ name: 'Особенности', desc: formNotes.trim() }];
      }

      if (editingId) {
        return apiFetch<{ ok: boolean; item: MonsterDto }>(`/api/compendium/monsters/${encodeURIComponent(editingId)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: formName,
            nameEn: formNameEn,
            cr: formCr,
            type: formType,
            folder: formFolder,
            isHorde: formIsHorde,
            data: dataPatch
          })
        });
      }

      return apiFetch<{ ok: boolean; item: MonsterDto }>('/api/compendium/monsters', {
        method: 'POST',
        body: JSON.stringify({
          name: formName,
          nameEn: formNameEn,
          cr: formCr,
          type: formType,
          folder: formFolder,
          isHorde: formIsHorde,
          data: dataPatch
        })
      });
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['compendium', 'monsters'] });
      setSelectedGlobalId(res.item.id);
      setEditorOpen(false);
      showToast(editingId ? 'Монстр обновлён' : 'Монстр добавлен в бестиарий');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения монстра', 'err');
    }
  });

  const deleteMonsterMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/compendium/monsters/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['compendium', 'monsters'] });
      setSelectedGlobalId(null);
      setMobileView('list');
      showToast('Монстр удалён');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка удаления', 'err');
    }
  });

  const openCreateModal = () => {
    setEditingId(null);
    setFormName('');
    setFormNameEn('');
    setFormCr('1');
    setFormType('humanoid');
    setFormFolder(folder || '');
    setFormIsHorde(false);
    setFormAc('12');
    setFormHp('22');
    setFormNotes('');
    setAiJsonText('');
    setEditorOpen(true);
  };

  const openEditModal = (m: MonsterDto) => {
    setEditingId(m.id);
    setFormName(m.name);
    setFormNameEn(m.nameEn);
    setFormCr(m.cr);
    setFormType(normalizeMonsterTypeValue(m.type));
    setFormFolder(m.folder);
    setFormIsHorde(m.isHorde);
    setFormAc(String(m.data.ac ?? 10));
    setFormHp(String(m.data.hp ?? 10));
    setFormNotes('');
    setAiJsonText('');
    setEditorOpen(true);
  };

  const handleImportAiJson = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(aiJsonText) as Record<string, unknown>;
      const res = await apiFetch<{ ok: boolean; item: MonsterDto }>('/api/compendium/monsters', {
        method: 'POST',
        body: JSON.stringify({
          name: String(parsed.name || 'Импортированный монстр'),
          nameEn: String(parsed.name_en || parsed.nameEn || ''),
          cr: String(parsed.cr ?? '1'),
          type: String(parsed.type || 'чудовище'),
          folder: String(parsed.folder || folder || 'Импорт ИИ'),
          isHorde: Boolean(parsed.isHorde),
          data: parsed
        })
      });
      void queryClient.invalidateQueries({ queryKey: ['compendium', 'monsters'] });
      setSelectedGlobalId(res.item.id);
      setEditorOpen(false);
      showToast(`Импортирован: ${res.item.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Некорректный JSON монстра', 'err');
    }
  };

  const d = activeMonster?.data ?? {};
  const stats = (d.stats && typeof d.stats === 'object' ? d.stats : {}) as Record<string, unknown>;
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Filters Bar */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <span className="form-label">Бестиарий ({total})</span>
          {isDm && (
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
              <Plus size={15} />
              Создать / Импорт ИИ
            </button>
          )}
        </div>

        <div className="mech-filters-grid">
          <div className="form-field">
            <label className="form-label" htmlFor="bestiary-search">Поиск</label>
            <div style={{ position: 'relative' }}>
              <input
                id="bestiary-search"
                className="input"
                value={q}
                onChange={(e) => handleFilterChange(setQ, e.target.value)}
                placeholder="Имя, тип или папка..."
              />
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="bestiary-folder">Папка</label>
            <select
              id="bestiary-folder"
              className="select"
              value={folder}
              onChange={(e) => handleFilterChange(setFolder, e.target.value)}
            >
              <option value="">Все папки</option>
              {folders.map((f) => (
                <option key={f} value={f}>{formatMonsterFolder(f)}</option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="bestiary-cr">Опасность (КО)</label>
            <select
              id="bestiary-cr"
              className="select"
              value={cr}
              onChange={(e) => handleFilterChange(setCr, e.target.value)}
            >
              <option value="">Любая</option>
              {MONSTER_CR_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  КО {c}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="bestiary-type">Тип</label>
            <select
              id="bestiary-type"
              className="select"
              value={typeFilter}
              onChange={(e) => handleFilterChange(setTypeFilter, e.target.value)}
            >
              <option value="">Все типы</option>
              {MONSTER_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="bestiary-horde">Формат</label>
            <select
              id="bestiary-horde"
              className="select"
              value={hordeFilter}
              onChange={(e) => {
                setHordeFilter(e.target.value as 'all' | 'true' | 'false');
                setOffset(0);
              }}
            >
              <option value="all">Все существа</option>
              <option value="true">Только орды</option>
              <option value="false">Обычные</option>
            </select>
          </div>
        </div>
      </div>

      {/* Split List / Detail */}
      <div className="split-workspace" data-mobile-view={mobileView}>
        <div className="split-list-column card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {listQuery.isLoading ? (
            <p style={{ color: 'var(--text-muted)' }}>Загрузка бестиария...</p>
          ) : items.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>Монстры не найдены.</p>
          ) : (
            items.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`list-item-card ${activeMonster?.id === m.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedGlobalId(m.id);
                  setMobileView('detail');
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {m.name}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {translateMonsterType(m.type)}{m.folder ? ` • ${formatMonsterFolder(m.folder)}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                  {m.isHorde && <span className="badge badge-dm">Орда</span>}
                  <span className="badge">КО {m.cr}</span>
                </div>
              </button>
            ))
          )}

          <div className="pagination-bar">
            <button
              type="button"
              className="btn btn-sm"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            >
              <ChevronLeft size={15} />
              Назад
            </button>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Стр. {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              Вперёд
              <ChevronRight size={15} />
            </button>
          </div>
        </div>

        {/* Statblock Detail */}
        <div className="split-detail-column">
          <button type="button" className="btn btn-sm mobile-back-btn" onClick={() => setMobileView('list')}>
            <ArrowLeft size={15} />
            К списку монстров
          </button>

          {!activeMonster ? (
            <div className="card" style={{ color: 'var(--text-muted)' }}>
              <Search size={18} style={{ marginRight: '8px', verticalAlign: 'middle' }} />
              Выберите существо из списка слева.
            </div>
          ) : (
            <article className="statblock-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.45rem', color: 'var(--text-main)' }}>
                    {activeMonster.name}
                  </h2>
                  <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                    {[translateMonsterSize(d.size_ru || d.size), translateMonsterType(activeMonster.type), d.alignment].filter(Boolean).join(', ')}
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {activeMonster.isHorde && (
                    <span className="badge badge-dm">
                      <Skull size={14} />
                      Орда
                    </span>
                  )}
                  <span className="badge badge-player">КО {activeMonster.cr}</span>
                  {isDm && (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => addToCombatMutation.mutate(activeMonster)}
                        disabled={addToCombatMutation.isPending}
                      >
                        <Swords size={15} />
                        В бой
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => openEditModal(activeMonster)}>
                        <Edit3 size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => deleteMonsterMutation.mutate(activeMonster.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px', fontSize: '0.9rem' }}>
                <div>
                  <Shield size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                  <strong>КЗ:</strong> {String(d.ac ?? '—')} {d.ac_note ? `(${String(d.ac_note)})` : ''}
                </div>
                <div>
                  <strong>Хиты:</strong> {String(d.hp ?? '—')}{' '}
                  {Boolean(d.hp_formula) && (
                    <>
                      (
                      <FormattedDiceText
                        text={String(d.hp_formula)}
                        labelPrefix={`${activeMonster.name}: Хиты`}
                        onRoll={handleRoll}
                      />
                      )
                    </>
                  )}
                </div>
                <div>
                  <strong>Скорость:</strong> {String(d.speed ?? '30 фт.')}
                </div>
              </div>

              {/* 6 Abilities */}
              <div className="statblock-abilities">
                {ABILITY_KEYS.map((ab) => {
                  const val = stats[ab.key] ?? 10;
                  const mod = formatMod(val);
                  return (
                    <div key={ab.key} className="statblock-ability-cell">
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>{ab.label}</span>
                      <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-main)' }}>{String(val)}</span>
                      <button
                        type="button"
                        className="dice-roll-btn"
                        style={{ marginTop: '2px' }}
                        onClick={() => handleRoll(`1d20${mod}`, `${activeMonster.name}: ${ab.label}`)}
                      >
                        {mod}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Secondary properties */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.88rem' }}>
                {Boolean(d.saves) && <div><strong>Спасброски:</strong> {String(d.saves)}</div>}
                {Boolean(d.skills) && <div><strong>Навыки:</strong> {String(d.skills)}</div>}
                {Boolean(d.dv) && <div><strong>Уязвимость к урону:</strong> {String(d.dv)}</div>}
                {Boolean(d.dr) && <div><strong>Сопротивление урону:</strong> {String(d.dr)}</div>}
                {Boolean(d.di) && <div><strong>Иммунитет к урону:</strong> {String(d.di)}</div>}
                {Boolean(d.ci) && <div><strong>Иммунитет к состояниям:</strong> {String(d.ci)}</div>}
                {Boolean(d.senses) && <div><strong>Чувства:</strong> {String(d.senses)}</div>}
                {Boolean(d.languages) && <div><strong>Языки:</strong> {String(d.languages)}</div>}
                {Boolean(d.source) && <div style={{ color: 'var(--text-muted)' }}><strong>Источник:</strong> {String(d.source)}</div>}
              </div>

              {Array.isArray(d.traits) && d.traits.length > 0 && (
                <section>
                  <h3 className="statblock-section-title">Способности</h3>
                  {renderAbilityBlocks(d.traits, activeMonster.name, spellIndex, handleRoll, setSpellModalQuery)}
                </section>
              )}

              {Array.isArray(d.actions) && d.actions.length > 0 && (
                <section>
                  <h3 className="statblock-section-title">Действия</h3>
                  {renderAbilityBlocks(d.actions, activeMonster.name, spellIndex, handleRoll, setSpellModalQuery)}
                </section>
              )}

              {Array.isArray(d.bonus_actions) && d.bonus_actions.length > 0 && (
                <section>
                  <h3 className="statblock-section-title">Бонусные действия</h3>
                  {renderAbilityBlocks(d.bonus_actions, activeMonster.name, spellIndex, handleRoll, setSpellModalQuery)}
                </section>
              )}

              {Array.isArray(d.reactions) && d.reactions.length > 0 && (
                <section>
                  <h3 className="statblock-section-title">Реакции</h3>
                  {renderAbilityBlocks(d.reactions, activeMonster.name, spellIndex, handleRoll, setSpellModalQuery)}
                </section>
              )}

              {Array.isArray(d.legendary) && d.legendary.length > 0 && (
                <section>
                  <h3 className="statblock-section-title">Легендарные действия</h3>
                  {renderAbilityBlocks(d.legendary, activeMonster.name, spellIndex, handleRoll, setSpellModalQuery)}
                </section>
              )}
            </article>
          )}
        </div>
      </div>

      {/* DM Create / Edit / AI Import Modal */}
      {editorOpen && (
        <div className="modal-overlay" onClick={() => setEditorOpen(false)}>
          <div className="modal-dialog" style={{ width: 'min(620px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{editingId ? 'Редактировать монстра' : 'Новый монстр / Импорт ИИ'}</h2>
              <button type="button" className="btn-icon" onClick={() => setEditorOpen(false)} aria-label="Закрыть">
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
              <div className="form-field">
                <label className="form-label">Название</label>
                <input className="input" value={formName} onChange={(e) => setFormName(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Опасность (КО)</label>
                <select className="select" value={formCr} onChange={(e) => setFormCr(e.target.value)}>
                  {MONSTER_CR_OPTIONS.map((c) => (
                    <option key={c} value={c}>КО {c}</option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Тип</label>
                <select className="select" value={formType} onChange={(e) => setFormType(e.target.value)}>
                  {MONSTER_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Папка</label>
                <input className="input" value={formFolder} onChange={(e) => setFormFolder(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">КЗ / Хиты</label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input className="input" value={formAc} onChange={(e) => setFormAc(e.target.value)} placeholder="КЗ" />
                  <input className="input" value={formHp} onChange={(e) => setFormHp(e.target.value)} placeholder="Хиты" />
                </div>
              </div>
            </div>

            <label className="checkbox-row">
              <input type="checkbox" checked={formIsHorde} onChange={(e) => setFormIsHorde(e.target.checked)} />
              Формат Орды
            </label>

            <div className="form-field">
              <label className="form-label">Краткое описание / Особенность</label>
              <textarea className="textarea" rows={3} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!formName.trim() || saveMonsterMutation.isPending}
                onClick={() => saveMonsterMutation.mutate()}
              >
                Сохранить монстра
              </button>
            </div>

            {!editingId && (
              <form onSubmit={handleImportAiJson} style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span className="form-label">
                  <FileJson size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                  Быстрый импорт JSON от ИИ
                </span>
                <textarea
                  className="textarea"
                  rows={4}
                  value={aiJsonText}
                  onChange={(e) => setAiJsonText(e.target.value)}
                  placeholder='{"name": "Страж Чёрного Заслона", "cr": "5", "ac": 16, "hp": 85, "actions": [...]}'
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-gold btn-sm" disabled={!aiJsonText.trim()}>
                    Импортировать JSON
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
