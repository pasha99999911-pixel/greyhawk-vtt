import type { AccessRule, PublicAccount } from '@greyhawk/shared';
import { Eye, EyeOff, Users } from 'lucide-react';
import { useAccountsQuery, useEffectiveViewer } from '../../hooks/useAuth';

interface AccessPickerProps {
  value: AccessRule;
  onChange: (next: AccessRule) => void;
  accounts?: PublicAccount[];
  label?: string;
}

export function AccessPicker({ value, onChange, accounts, label = 'Видимость для игроков' }: AccessPickerProps) {
  const { actualIsDm } = useEffectiveViewer();
  const accountsQuery = useAccountsQuery(actualIsDm && !accounts);
  const accountList = accounts ?? accountsQuery.data?.accounts ?? [];

  const setMode = (mode: AccessRule['mode']) => {
    onChange({
      mode,
      accounts: mode === 'selected' ? value.accounts : []
    });
  };

  const toggleAccount = (accountId: string) => {
    const exists = value.accounts.includes(accountId);
    const nextAccounts = exists
      ? value.accounts.filter((id) => id !== accountId)
      : [...value.accounts, accountId];
    onChange({
      mode: 'selected',
      accounts: nextAccounts
    });
  };

  return (
    <div className="access-picker">
      <span className="form-label">{label}</span>

      <div className="access-mode-row" role="group" aria-label={label}>
        <button
          type="button"
          className={`access-mode-btn ${value.mode === 'all' ? 'active' : ''}`}
          onClick={() => setMode('all')}
        >
          <Eye size={14} />
          Все игроки
        </button>
        <button
          type="button"
          className={`access-mode-btn ${value.mode === 'hidden' ? 'active' : ''}`}
          onClick={() => setMode('hidden')}
        >
          <EyeOff size={14} />
          Только Мастер
        </button>
        <button
          type="button"
          className={`access-mode-btn ${value.mode === 'selected' ? 'active' : ''}`}
          onClick={() => setMode('selected')}
        >
          <Users size={14} />
          Выбранные
        </button>
      </div>

      {value.mode === 'selected' && (
        <div className="access-accounts-grid">
          {accountList.length === 0 ? (
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Нет доступных аккаунтов игроков
            </span>
          ) : (
            accountList.map((acc) => (
              <label key={acc.id} className="checkbox-row">
                <input
                  type="checkbox"
                  checked={value.accounts.includes(acc.id)}
                  onChange={() => toggleAccount(acc.id)}
                />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {acc.displayName}
                </span>
              </label>
            ))
          )}
        </div>
      )}
    </div>
  );
}
