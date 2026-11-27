import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Crown, KeyRound, LogIn, LogOut, UserPlus, UserRound, X } from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { apiFetch, type AuthMeResponse } from '../../lib/api';
import { reconnectSocket } from '../../lib/socket';
import { useUiStore } from '../../stores/uiStore';

type ModalMode = 'player-login' | 'player-register' | 'dm-login' | 'change-password';

export function RoleLoginModal() {
  const open = useUiStore((s) => s.loginModalOpen);
  const setOpen = useUiStore((s) => s.setLoginModalOpen);
  const setImpersonateAccountId = useUiStore((s) => s.setImpersonateAccountId);

  const queryClient = useQueryClient();
  const { actualIsDm, actualAccount, actualRole } = useEffectiveViewer();

  const [mode, setMode] = useState<ModalMode>('player-login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [characterName, setCharacterName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  if (!open) return null;

  const refreshSession = async (nextAuth?: AuthMeResponse) => {
    if (nextAuth) {
      queryClient.setQueryData(['auth', 'me'], nextAuth);
    } else {
      await queryClient.refetchQueries({ queryKey: ['auth', 'me'] });
    }
    await queryClient.invalidateQueries({
      predicate: (q) => q.queryKey[0] !== 'auth'
    });
    reconnectSocket();
  };

  const resetMessages = () => {
    setError(null);
    setSuccess(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);

    try {
      if (mode === 'player-login') {
        const res = await apiFetch<AuthMeResponse>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password })
        });
        setImpersonateAccountId(null);
        await refreshSession({ role: res.role, isDm: res.isDm, account: res.account });
        setOpen(false);
      } else if (mode === 'player-register') {
        const res = await apiFetch<AuthMeResponse>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            username,
            password,
            displayName: displayName.trim() || undefined,
            characterName: characterName.trim() || undefined
          })
        });
        setImpersonateAccountId(null);
        await refreshSession({ role: res.role, isDm: res.isDm, account: res.account });
        setOpen(false);
      } else if (mode === 'dm-login') {
        const res = await apiFetch<AuthMeResponse>('/api/auth/dm-login', {
          method: 'POST',
          body: JSON.stringify({ password })
        });
        setImpersonateAccountId(null);
        await refreshSession({ role: res.role, isDm: res.isDm, account: res.account });
        setOpen(false);
      } else if (mode === 'change-password') {
        await apiFetch('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword })
        });
        setCurrentPassword('');
        setNewPassword('');
        setSuccess('Пароль успешно обновлён');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка авторизации');
    } finally {
      setBusy(false);
    }
  };

  const handleGuestLogout = async () => {
    resetMessages();
    setBusy(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      setImpersonateAccountId(null);
      await refreshSession({ role: 'guest', isDm: false, account: null });
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выйти');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => setOpen(false)}>
      <div className="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="role-modal-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="role-modal-title" className="modal-title">
            <LogIn size={20} />
            Вход и выбор роли
          </h2>
          <button type="button" className="btn-icon" onClick={() => setOpen(false)} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <span className="badge">
            Текущая роль: {actualIsDm ? 'Мастер' : actualAccount ? actualAccount.displayName : 'Гость'} ({actualRole})
          </span>
          {(actualIsDm || actualAccount) && (
            <button type="button" className="btn btn-sm" onClick={handleGuestLogout} disabled={busy}>
              <LogOut size={14} />
              Войти как Гость
            </button>
          )}
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={`modal-tab ${mode === 'player-login' ? 'active' : ''}`}
            onClick={() => {
              resetMessages();
              setMode('player-login');
            }}
          >
            <UserRound size={15} />
            Игрок
          </button>
          <button
            type="button"
            className={`modal-tab ${mode === 'player-register' ? 'active' : ''}`}
            onClick={() => {
              resetMessages();
              setMode('player-register');
            }}
          >
            <UserPlus size={15} />
            Регистрация
          </button>
          <button
            type="button"
            className={`modal-tab ${mode === 'dm-login' ? 'active' : ''}`}
            onClick={() => {
              resetMessages();
              setMode('dm-login');
            }}
          >
            <Crown size={15} />
            Мастер
          </button>
          {actualAccount && (
            <button
              type="button"
              className={`modal-tab ${mode === 'change-password' ? 'active' : ''}`}
              onClick={() => {
                resetMessages();
                setMode('change-password');
              }}
            >
              <KeyRound size={15} />
              Пароль
            </button>
          )}
        </div>

        {error && <div className="error-banner">{error}</div>}
        {success && <div className="success-banner">{success}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {(mode === 'player-login' || mode === 'player-register') && (
            <>
              <div className="form-field">
                <label className="form-label" htmlFor="auth-username">Логин</label>
                <input
                  id="auth-username"
                  className="input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Логин игрока"
                  required
                  autoComplete="username"
                />
              </div>

              {mode === 'player-register' && (
                <>
                  <div className="form-field">
                    <label className="form-label" htmlFor="auth-display">Отображаемое имя</label>
                    <input
                      id="auth-display"
                      className="input"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Например, Павел"
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="auth-char">Имя персонажа</label>
                    <input
                      id="auth-char"
                      className="input"
                      value={characterName}
                      onChange={(e) => setCharacterName(e.target.value)}
                      placeholder="Необязательно"
                    />
                  </div>
                </>
              )}

              <div className="form-field">
                <label className="form-label" htmlFor="auth-password">Пароль</label>
                <input
                  id="auth-password"
                  type="password"
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Минимум 4 символа"
                  required
                  autoComplete={mode === 'player-register' ? 'new-password' : 'current-password'}
                />
              </div>
            </>
          )}

          {mode === 'dm-login' && (
            <div className="form-field">
              <label className="form-label" htmlFor="dm-password">Пароль Мастера</label>
              <input
                id="dm-password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Введите пароль Мастера"
                required
                autoComplete="current-password"
              />
            </div>
          )}

          {mode === 'change-password' && (
            <>
              <div className="form-field">
                <label className="form-label" htmlFor="cur-pass">Текущий пароль</label>
                <input
                  id="cur-pass"
                  type="password"
                  className="input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="new-pass">Новый пароль</label>
                <input
                  id="new-pass"
                  type="password"
                  className="input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  autoComplete="new-password"
                />
              </div>
            </>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              Отмена
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy
                ? 'Выполняется...'
                : mode === 'player-login'
                  ? 'Войти'
                  : mode === 'player-register'
                    ? 'Создать аккаунт'
                    : mode === 'dm-login'
                      ? 'Войти как Мастер'
                      : 'Сменить пароль'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
