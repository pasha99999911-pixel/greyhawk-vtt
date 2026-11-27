import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_PERMISSIONS, type AccountPermissions, type PublicAccount } from '@greyhawk/shared';
import {
  ArrowLeft,
  Eye,
  KeyRound,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  UserCog
} from 'lucide-react';
import { useAccountsQuery, useEffectiveViewer } from '../../hooks/useAuth';
import { apiFetch } from '../../lib/api';
import { useUiStore } from '../../stores/uiStore';

const TAB_PERMISSION_LABELS: Array<{ key: keyof AccountPermissions['tabs']; label: string }> = [
  { key: 'map', label: 'Карта Оэрта' },
  { key: 'lore', label: 'Лор и Хроника' },
  { key: 'mechanics', label: 'Бестиарий / Гримуар / Черты' },
  { key: 'party', label: 'Портал Партии' },
  { key: 'calendar', label: 'Календарь и Погода' },
  { key: 'dice', label: 'Броски кубов' },
  { key: 'sheet', label: 'Лист персонажа' }
];

export function AccountsAdminPanel() {
  const { isDm, actualIsDm } = useEffectiveViewer();
  const setImpersonateAccountId = useUiStore((s) => s.setImpersonateAccountId);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const queryClient = useQueryClient();

  const accountsQuery = useAccountsQuery(actualIsDm);
  const accounts = accountsQuery.data?.accounts ?? [];

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create form state
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newCharacterName, setNewCharacterName] = useState('');

  // Edit form state
  const [draftDisplayName, setDraftDisplayName] = useState('');
  const [draftCharacterName, setDraftCharacterName] = useState('');
  const [draftRole, setDraftRole] = useState<'player' | 'dm'>('player');
  const [draftActive, setDraftActive] = useState(true);
  const [draftPermissions, setDraftPermissions] = useState<AccountPermissions>(DEFAULT_PERMISSIONS);
  const [resetPassValue, setResetPassValue] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectedAccount = accounts.find((a) => a.id === selectedId) ?? accounts[0] ?? null;

  useEffect(() => {
    if (!selectedId && accounts.length > 0) {
      setSelectedId(accounts[0].id);
    }
  }, [accounts, selectedId]);

  useEffect(() => {
    if (!selectedAccount) return;
    setDraftDisplayName(selectedAccount.displayName);
    setDraftCharacterName(selectedAccount.characterName);
    setDraftRole(selectedAccount.role);
    setDraftActive(selectedAccount.active);
    setDraftPermissions(selectedAccount.permissions ?? DEFAULT_PERMISSIONS);
    setResetPassValue('');
  }, [selectedAccount?.id, selectedAccount]);

  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<{ ok: boolean; account?: PublicAccount; accounts: PublicAccount[] }>('/api/accounts', {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['accounts'], { accounts: data.accounts });
      if (data.account) {
        setSelectedId(data.account.id);
      }
    },
    onError: (err) => {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Ошибка операции' });
    }
  });

  if (!isDm) {
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'flex-start' }}>
        <div className="badge badge-dm">
          <ShieldAlert size={14} />
          Только для Мастера
        </div>
        <p>Управление аккаунтами и правами вкладок доступно только Мастеру кампании.</p>
        <button type="button" className="btn btn-primary" onClick={() => setActiveTab('hub')}>
          Вернуться в Хаб
        </button>
      </div>
    );
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    await mutation.mutateAsync({
      action: 'create',
      username: newUsername,
      password: newPassword,
      displayName: newDisplayName.trim() || undefined,
      characterName: newCharacterName.trim() || undefined
    });
    setNewUsername('');
    setNewPassword('');
    setNewDisplayName('');
    setNewCharacterName('');
    setShowCreateForm(false);
    setMobileView('detail');
    setFeedback({ type: 'ok', text: 'Аккаунт создан' });
  };

  const handleSave = async () => {
    if (!selectedAccount) return;
    setFeedback(null);
    await mutation.mutateAsync({
      action: 'update',
      id: selectedAccount.id,
      displayName: draftDisplayName,
      characterName: draftCharacterName,
      role: draftRole,
      active: draftActive,
      permissions: draftPermissions
    });
    setFeedback({ type: 'ok', text: 'Изменения сохранены' });
  };

  const handleResetPassword = async () => {
    if (!selectedAccount || resetPassValue.length < 4) {
      setFeedback({ type: 'err', text: 'Новый пароль должен быть не короче 4 символов' });
      return;
    }
    setFeedback(null);
    await mutation.mutateAsync({
      action: 'reset_password',
      id: selectedAccount.id,
      password: resetPassValue
    });
    setResetPassValue('');
    setFeedback({ type: 'ok', text: 'Пароль сброшен' });
  };

  const handleDelete = async () => {
    if (!selectedAccount) return;
    setFeedback(null);
    await mutation.mutateAsync({
      action: 'delete',
      id: selectedAccount.id
    });
    setSelectedId(null);
    setMobileView('list');
    setFeedback({ type: 'ok', text: 'Аккаунт удалён' });
  };

  const handleImpersonate = () => {
    if (!selectedAccount) return;
    setImpersonateAccountId(selectedAccount.id);
    setActiveTab('hub');
  };

  const toggleTabPermission = (tabKey: keyof AccountPermissions['tabs']) => {
    setDraftPermissions((prev) => ({
      ...prev,
      tabs: {
        ...prev.tabs,
        [tabKey]: !prev.tabs[tabKey]
      }
    }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <UserCog size={22} />
          <div>
            <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.35rem', color: 'var(--text-main)' }}>
              Аккаунты и права игроков
            </h1>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Настройка доступа к вкладкам, листам и режим предпросмотра глазами игрока
            </p>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setShowCreateForm((v) => !v);
            setFeedback(null);
          }}
        >
          <Plus size={16} />
          {showCreateForm ? 'Скрыть форму' : 'Новый игрок'}
        </button>
      </div>

      {showCreateForm && (
        <form className="card" onSubmit={handleCreate} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', alignItems: 'end' }}>
          <div className="form-field">
            <label className="form-label" htmlFor="new-acc-user">Логин</label>
            <input id="new-acc-user" className="input" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="new-acc-pass">Пароль</label>
            <input id="new-acc-pass" type="password" className="input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="new-acc-name">Имя</label>
            <input id="new-acc-name" className="input" value={newDisplayName} onChange={(e) => setNewDisplayName(e.target.value)} />
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="new-acc-char">Персонаж</label>
            <input id="new-acc-char" className="input" value={newCharacterName} onChange={(e) => setNewCharacterName(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={mutation.isPending}>
            Создать
          </button>
        </form>
      )}

      <div className="split-workspace" data-mobile-view={mobileView}>
        {/* Left List */}
        <div className="split-list-column card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <span className="form-label">Список аккаунтов ({accounts.length})</span>
          {accountsQuery.isLoading ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Загрузка...</p>
          ) : accounts.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Игроки ещё не добавлены.</p>
          ) : (
            accounts.map((acc) => (
              <button
                key={acc.id}
                type="button"
                className={`list-item-card ${selectedAccount?.id === acc.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedId(acc.id);
                  setMobileView('detail');
                  setFeedback(null);
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {acc.displayName}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    @{acc.username} {acc.characterName ? `• ${acc.characterName}` : ''}
                  </div>
                </div>
                <span className={`badge ${acc.role === 'dm' ? 'badge-dm' : 'badge-player'}`}>
                  {acc.active ? (acc.role === 'dm' ? 'Мастер' : 'Игрок') : 'Откл.'}
                </span>
              </button>
            ))
          )}
        </div>

        {/* Right Detail */}
        <div className="split-detail-column card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <button type="button" className="btn btn-sm mobile-back-btn" onClick={() => setMobileView('list')}>
            <ArrowLeft size={15} />
            К списку игроков
          </button>

          {!selectedAccount ? (
            <p style={{ color: 'var(--text-muted)' }}>Выберите аккаунт слева или создайте новый.</p>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.2rem', color: 'var(--text-main)' }}>
                    {selectedAccount.displayName}
                  </h2>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>@{selectedAccount.username}</span>
                </div>

                <button type="button" className="btn btn-gold" onClick={handleImpersonate}>
                  <Eye size={16} />
                  Смотреть глазами игрока
                </button>
              </div>

              {feedback && (
                <div className={feedback.type === 'ok' ? 'success-banner' : 'error-banner'}>
                  {feedback.text}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
                <div className="form-field">
                  <label className="form-label" htmlFor="edit-display">Отображаемое имя</label>
                  <input id="edit-display" className="input" value={draftDisplayName} onChange={(e) => setDraftDisplayName(e.target.value)} />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="edit-char">Имя персонажа</label>
                  <input id="edit-char" className="input" value={draftCharacterName} onChange={(e) => setDraftCharacterName(e.target.value)} />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="edit-role">Роль</label>
                  <select id="edit-role" className="select" value={draftRole} onChange={(e) => setDraftRole(e.target.value as 'player' | 'dm')}>
                    <option value="player">Игрок</option>
                    <option value="dm">Мастер</option>
                  </select>
                </div>
                <div className="form-field">
                  <span className="form-label">Статус</span>
                  <label className="checkbox-row">
                    <input type="checkbox" checked={draftActive} onChange={(e) => setDraftActive(e.target.checked)} />
                    Аккаунт активен
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span className="form-label">Доступ к вкладкам</span>
                <div className="access-accounts-grid">
                  {TAB_PERMISSION_LABELS.map((item) => (
                    <label key={item.key} className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={Boolean(draftPermissions.tabs[item.key])}
                        onChange={() => toggleTabPermission(item.key)}
                      />
                      {item.label}
                    </label>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span className="form-label">Права на листы и партию</span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={draftPermissions.capabilities.editOwnSheet}
                      onChange={(e) =>
                        setDraftPermissions((prev) => ({
                          ...prev,
                          capabilities: { ...prev.capabilities, editOwnSheet: e.target.checked }
                        }))
                      }
                    />
                    Редактировать свой лист
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={draftPermissions.capabilities.editPartyInventory}
                      onChange={(e) =>
                        setDraftPermissions((prev) => ({
                          ...prev,
                          capabilities: { ...prev.capabilities, editPartyInventory: e.target.checked }
                        }))
                      }
                    />
                    Править рюкзак партии
                  </label>
                  <div className="form-field">
                    <label className="form-label" htmlFor="edit-other-sheets">Чужие листы</label>
                    <select
                      id="edit-other-sheets"
                      className="select"
                      value={draftPermissions.capabilities.viewOtherSheets}
                      onChange={(e) =>
                        setDraftPermissions((prev) => ({
                          ...prev,
                          capabilities: {
                            ...prev.capabilities,
                            viewOtherSheets: e.target.value as 'none' | 'summary' | 'full'
                          }
                        }))
                      }
                    >
                      <option value="none">Скрыты</option>
                      <option value="summary">Краткая сводка</option>
                      <option value="full">Полный просмотр</option>
                    </select>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'space-between', paddingTop: '8px', borderTop: '1px solid var(--border-color)' }}>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="password"
                    className="input"
                    style={{ width: '190px' }}
                    value={resetPassValue}
                    onChange={(e) => setResetPassValue(e.target.value)}
                    placeholder="Новый пароль..."
                  />
                  <button type="button" className="btn" onClick={handleResetPassword} disabled={mutation.isPending}>
                    <KeyRound size={15} />
                    Сбросить пароль
                  </button>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={mutation.isPending}>
                    <Trash2 size={15} />
                    Удалить
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleSave} disabled={mutation.isPending}>
                    <Save size={15} />
                    Сохранить
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
