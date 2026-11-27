import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccessRule, PartyStateDto } from '@greyhawk/shared';
import { Backpack, BookText, Coins, Lock, Plus, Save, Trash2, Users } from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { apiFetch } from '../../lib/api';
import { useUiStore } from '../../stores/uiStore';
import { AccessPicker } from '../auth/AccessPicker';
import { DmNotesView } from './DmNotesView';

const COIN_DEFS = [
  { key: 'pp', label: 'Платиновые (pp)' },
  { key: 'gp', label: 'Золотые (gp)' },
  { key: 'ep', label: 'Электрум (ep)' },
  { key: 'sp', label: 'Серебряные (sp)' },
  { key: 'cp', label: 'Медные (cp)' }
] as const;

interface InventoryItem {
  id: string;
  name: string;
  qty: number;
  note?: string;
  access?: AccessRule;
}

interface ChronicleEntry {
  id: string;
  title: string;
  date?: string;
  body: string;
  access?: AccessRule;
}

export function PartyPortalView() {
  const { isDm, viewer } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const canEditInventory = isDm || Boolean(viewer?.permissions?.capabilities?.editPartyInventory);

  const partyQuery = useQuery({
    queryKey: ['party'],
    queryFn: () => apiFetch<{ party: PartyStateDto }>('/api/party'),
    staleTime: 20_000
  });

  const party = partyQuery.data?.party;
  const [coinsDraft, setCoinsDraft] = useState<Record<string, number>>({ pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 });
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState(1);
  const [newItemNote, setNewItemNote] = useState('');
  const [newItemAccess, setNewItemAccess] = useState<AccessRule>({ mode: 'all', accounts: [] });

  const [chrTitle, setChrTitle] = useState('');
  const [chrDate, setChrDate] = useState('');
  const [chrBody, setChrBody] = useState('');
  const [chrAccess, setChrAccess] = useState<AccessRule>({ mode: 'all', accounts: [] });

  useEffect(() => {
    if (party?.coins) {
      setCoinsDraft({
        pp: Number(party.coins.pp) || 0,
        gp: Number(party.coins.gp) || 0,
        ep: Number(party.coins.ep) || 0,
        sp: Number(party.coins.sp) || 0,
        cp: Number(party.coins.cp) || 0
      });
    }
  }, [party]);

  const patchPartyMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<{ ok: boolean; party: PartyStateDto }>('/api/party', {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(['party'], { party: res.party });
      showToast('Портал партии обновлён');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Ошибка обновления партии', 'err');
    }
  });

  const inventory = (Array.isArray(party?.inventory) ? party.inventory : []) as InventoryItem[];
  const chronicle = (Array.isArray(party?.chronicle) ? party.chronicle : []) as ChronicleEntry[];

  const handleSaveCoins = () => {
    patchPartyMutation.mutate({ coins: coinsDraft });
  };

  const handleAddItem = (e: FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) return;
    const nextItem: InventoryItem = {
      id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: newItemName.trim(),
      qty: Math.max(1, Number(newItemQty) || 1),
      note: newItemNote.trim() || undefined,
      ...(isDm ? { access: newItemAccess } : {})
    };
    patchPartyMutation.mutate({ inventory: [nextItem, ...inventory] });
    setNewItemName('');
    setNewItemQty(1);
    setNewItemNote('');
    setNewItemAccess({ mode: 'all', accounts: [] });
  };

  const handleRemoveItem = (id: string) => {
    patchPartyMutation.mutate({ inventory: inventory.filter((item) => item.id !== id) });
  };

  const handleAddChronicle = (e: FormEvent) => {
    e.preventDefault();
    if (!isDm || !chrTitle.trim()) return;
    const nextEntry: ChronicleEntry = {
      id: `chr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: chrTitle.trim(),
      date: chrDate.trim() || undefined,
      body: chrBody.trim(),
      access: chrAccess
    };
    patchPartyMutation.mutate({ chronicle: [nextEntry, ...chronicle] });
    setChrTitle('');
    setChrDate('');
    setChrBody('');
    setChrAccess({ mode: 'all', accounts: [] });
  };

  const handleRemoveChronicle = (id: string) => {
    if (!isDm) return;
    patchPartyMutation.mutate({ chronicle: chronicle.filter((c) => c.id !== id) });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Users size={22} />
          <div>
            <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.35rem', color: 'var(--text-main)' }}>
              {party?.partyName ?? 'Портал Партии'}
            </h1>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Общая казна, рюкзак отряда и хроника приключений
            </p>
          </div>
        </div>
        {!canEditInventory && (
          <span className="badge">
            <Lock size={13} />
            Только чтение (нет права editPartyInventory)
          </span>
        )}
      </div>

      {/* Coins */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Coins size={18} />
            Казна отряда
          </h2>
          {canEditInventory && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveCoins} disabled={patchPartyMutation.isPending}>
              <Save size={14} />
              Сохранить монеты
            </button>
          )}
        </div>

        <div className="coins-grid">
          {COIN_DEFS.map((c) => (
            <div key={c.key} className="coin-card">
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>{c.label}</span>
              <input
                type="number"
                className="input"
                style={{ textAlign: 'center', fontWeight: 700 }}
                disabled={!canEditInventory}
                value={coinsDraft[c.key] ?? 0}
                onChange={(e) => setCoinsDraft((prev) => ({ ...prev, [c.key]: Number(e.target.value) || 0 }))}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Inventory + Chronicle */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px', alignItems: 'start' }}>
        {/* Backpack */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Backpack size={18} />
            Рюкзак партии ({inventory.length})
          </h2>

          {canEditInventory && (
            <form onSubmit={handleAddItem} style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingBottom: '10px', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  className="input"
                  style={{ flex: '1 1 160px' }}
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="Название предмета..."
                  required
                />
                <input
                  type="number"
                  min={1}
                  className="input"
                  style={{ width: '80px' }}
                  value={newItemQty}
                  onChange={(e) => setNewItemQty(Number(e.target.value) || 1)}
                />
              </div>
              <input
                className="input"
                value={newItemNote}
                onChange={(e) => setNewItemNote(e.target.value)}
                placeholder="Заметка / свойства (необязательно)"
              />
              {isDm && <AccessPicker value={newItemAccess} onChange={setNewItemAccess} label="Видимость предмета" />}
              <button type="submit" className="btn btn-primary btn-sm" disabled={patchPartyMutation.isPending}>
                <Plus size={14} />
                Добавить в рюкзак
              </button>
            </form>
          )}

          {inventory.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Рюкзак пуст.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {inventory.map((item) => (
                <div key={item.id} className="shop-item-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                      {item.name} <span className="badge">×{item.qty ?? 1}</span>
                    </div>
                    {item.note && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{item.note}</div>}
                  </div>
                  {canEditInventory && (
                    <button type="button" className="btn-icon" onClick={() => handleRemoveItem(item.id)} aria-label="Удалить предмет">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Chronicle */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BookText size={18} />
            Хроника отряда ({chronicle.length})
          </h2>

          {isDm && (
            <form onSubmit={handleAddChronicle} style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingBottom: '10px', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  className="input"
                  style={{ flex: '1 1 180px' }}
                  value={chrTitle}
                  onChange={(e) => setChrTitle(e.target.value)}
                  placeholder="Заголовок события..."
                  required
                />
                <input
                  className="input"
                  style={{ width: '140px' }}
                  value={chrDate}
                  onChange={(e) => setChrDate(e.target.value)}
                  placeholder="Дата (591 ОЛ)"
                />
              </div>
              <textarea
                className="textarea"
                rows={3}
                value={chrBody}
                onChange={(e) => setChrBody(e.target.value)}
                placeholder="Описание произошедшего..."
              />
              <AccessPicker value={chrAccess} onChange={setChrAccess} label="Видимость записи хроники" />
              <button type="submit" className="btn btn-primary btn-sm" disabled={patchPartyMutation.isPending}>
                <Plus size={14} />
                Добавить в хронику
              </button>
            </form>
          )}

          {chronicle.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Записей в хронике пока нет.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {chronicle.map((c) => (
                <div key={c.id} className="shop-item-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <strong style={{ color: 'var(--text-main)' }}>
                      {c.title} {c.date ? <span className="badge">{c.date}</span> : null}
                    </strong>
                    {isDm && (
                      <button type="button" className="btn-icon" onClick={() => handleRemoveChronicle(c.id)} aria-label="Удалить запись">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                  {c.body && <p style={{ fontSize: '0.88rem', whiteSpace: 'pre-wrap' }}>{c.body}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* DM Notes strictly DM-only */}
      {isDm && <DmNotesView />}
    </div>
  );
}
