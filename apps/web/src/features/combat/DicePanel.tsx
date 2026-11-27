import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CombatStateDto } from '@greyhawk/shared';
import { Dices, EyeOff, Send, Trash2 } from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { apiFetch } from '../../lib/api';
import { rollDiceViaApi } from '../../lib/compendiumApi';
import { useUiStore } from '../../stores/uiStore';

const QUICK_DICE = ['1d4', '1d6', '1d8', '1d10', '1d12', '1d20', '1d100'] as const;

export function DicePanel() {
  const { isDm } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [formula, setFormula] = useState('1d20');
  const [label, setLabel] = useState('');
  const [secret, setSecret] = useState(false);

  const combatQuery = useQuery({
    queryKey: ['combat'],
    queryFn: () => apiFetch<{ combat: CombatStateDto }>('/api/combat'),
    staleTime: 10_000
  });

  const rollMutation = useMutation({
    mutationFn: (args: { f: string; l?: string; s?: boolean }) =>
      rollDiceViaApi(args.f, args.l, Boolean(args.s && isDm)),
    onSuccess: (entry) => {
      void queryClient.invalidateQueries({ queryKey: ['combat'] });
      showToast(`${entry.label || entry.formula}: ${entry.total} [${entry.rolls.join(', ')}]`);
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка броска', 'err')
  });

  const clearLogMutation = useMutation({
    mutationFn: () => apiFetch('/api/combat/dice-log', { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['combat'] });
      showToast('История бросков очищена');
    }
  });

  const handleCustomSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!formula.trim()) return;
    rollMutation.mutate({ f: formula.trim(), l: label.trim() || undefined, s: secret });
  };

  const diceLog = combatQuery.data?.combat.diceLog ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.35rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Dices size={22} />
            Броски кубов
          </h1>
          {isDm && diceLog.length > 0 && (
            <button type="button" className="btn btn-danger btn-sm" onClick={() => clearLogMutation.mutate()}>
              <Trash2 size={14} />
              Очистить лог
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {QUICK_DICE.map((d) => (
            <button
              key={d}
              type="button"
              className="btn btn-sm"
              style={{ fontFamily: 'var(--font-mono)' }}
              onClick={() => rollMutation.mutate({ f: d, l: label.trim() || undefined, s: secret })}
              disabled={rollMutation.isPending}
            >
              {d}
            </button>
          ))}
        </div>

        <form onSubmit={handleCustomSubmit} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="input"
            style={{ width: '150px', fontFamily: 'var(--font-mono)' }}
            value={formula}
            onChange={(e) => setFormula(e.target.value)}
            placeholder="2d20kh1+5"
            required
          />
          <input
            className="input"
            style={{ flex: '1 1 180px' }}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Подпись броска (напр. Инициатива)"
          />
          {isDm && (
            <label className="checkbox-row">
              <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
              <EyeOff size={14} />
              Скрытый (Мастер)
            </label>
          )}
          <button type="submit" className="btn btn-primary" disabled={rollMutation.isPending}>
            <Send size={15} />
            Бросить
          </button>
        </form>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <span className="form-label">История бросков ({diceLog.length})</span>
        {diceLog.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Бросков пока нет.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {diceLog.map((entry) => (
              <div key={entry.id} className="shop-item-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <strong>{entry.rollerName}</strong>
                    <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>{entry.formula}</span>
                    {entry.label && <span style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>{entry.label}</span>}
                    {entry.secret && (
                      <span className="badge badge-dm">
                        <EyeOff size={12} />
                        Скрытый
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                    Кубы: [{entry.rolls.join(', ')}] {entry.modifier ? (entry.modifier > 0 ? `+ ${entry.modifier}` : `- ${Math.abs(entry.modifier)}`) : ''}
                  </div>
                </div>
                <span className="badge badge-player" style={{ fontSize: '1.05rem', fontFamily: 'var(--font-mono)' }}>
                  {entry.total}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
