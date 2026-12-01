import { useState, type ReactNode } from 'react';
import { canAccessTab } from '@greyhawk/shared';
import {
  Compass,
  Crown,
  Eye,
  Heart,
  LogIn,
  Menu,
  Moon,
  Search,
  Shield,
  Sun,
  UserCheck,
  UserRound,
  X
} from 'lucide-react';
import { APP_TABS } from '../config/tabs';
import { useEffectiveViewer } from '../hooks/useAuth';
import { useUiStore } from '../stores/uiStore';

interface NavigationShellProps {
  children: ReactNode;
}

export function NavigationShell({ children }: NavigationShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const activeTab = useUiStore((s) => s.activeTab);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const setLoginModalOpen = useUiStore((s) => s.setLoginModalOpen);
  const setGlobalSearchOpen = useUiStore((s) => s.setGlobalSearchOpen);
  const setDmScreenOpen = useUiStore((s) => s.setDmScreenOpen);

  const {
    isDm,
    role,
    viewer,
    isImpersonating,
    impersonatedAccount,
    stopImpersonating
  } = useEffectiveViewer();

  const visibleTabs = APP_TABS.filter((tab) => canAccessTab(tab.id, viewer, isDm));
  const currentTabMeta = APP_TABS.find((t) => t.id === activeTab);

  const handleSelectTab = (tabId: typeof activeTab) => {
    setActiveTab(tabId);
    setDrawerOpen(false);
  };

  const roleLabel = isDm
    ? 'Мастер'
    : viewer
      ? viewer.displayName
      : 'Гость';

  const RoleIcon = isDm ? Crown : viewer ? UserCheck : UserRound;

  return (
    <div className="app-shell">
      {/* Desktop Left Rail */}
      <aside className="ttg-sidebar" aria-label="Навигация">
        <button
          type="button"
          className={`btn-logo-hub ${activeTab === 'hub' ? 'active' : ''}`}
          data-tooltip="Хаб кампании"
          onClick={() => handleSelectTab('hub')}
          aria-label="Хаб кампании"
        >
          <Compass size={22} />
        </button>

        <div className="ttg-rail-divider" />

        <nav className="ttg-rail-nav">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`ttg-rail-btn ${activeTab === tab.id ? 'active' : ''}`}
                data-tooltip={tab.title}
                onClick={() => handleSelectTab(tab.id)}
                aria-label={tab.title}
              >
                <Icon size={20} />
              </button>
            );
          })}
        </nav>

        <div className="ttg-rail-spacer" />

        <div className="ttg-rail-footer">
          <button
            type="button"
            className="ttg-rail-btn"
            data-tooltip="Быстрый поиск (Ctrl+K)"
            onClick={() => setGlobalSearchOpen(true)}
            aria-label="Быстрый поиск"
          >
            <Search size={19} />
          </button>

          {isDm && (
            <button
              type="button"
              className="ttg-rail-btn"
              data-tooltip="Ширма Мастера"
              onClick={() => setDmScreenOpen(true)}
              aria-label="Ширма Мастера"
            >
              <Shield size={19} />
            </button>
          )}

          <button
            type="button"
            className="ttg-rail-btn"
            data-tooltip={
              theme === 'cyberpunk'
                ? 'Тема: Пергамент'
                : theme === 'parchment'
                  ? 'Тема: Май Литл Пони'
                  : 'Тема: Киберпанк'
            }
            onClick={toggleTheme}
            aria-label="Переключить тему"
          >
            {theme === 'cyberpunk' ? (
              <Sun size={19} />
            ) : theme === 'parchment' ? (
              <Heart size={19} />
            ) : (
              <Moon size={19} />
            )}
          </button>

          <button
            type="button"
            className="ttg-rail-btn"
            data-tooltip={`Вход (${roleLabel})`}
            onClick={() => setLoginModalOpen(true)}
            aria-label="Вход и роль"
          >
            <RoleIcon size={19} />
          </button>
        </div>
      </aside>

      {/* Mobile Compact Topbar (<= 900px) */}
      <header className="ttg-mobile-topbar">
        <div className="mobile-top-left">
          <button
            type="button"
            className={`btn-logo-hub btn-logo-hub-mobile ${activeTab === 'hub' ? 'active' : ''}`}
            onClick={() => handleSelectTab('hub')}
            aria-label="Хаб"
          >
            <Compass size={20} />
          </button>
          <div className="mobile-brand-meta" onClick={() => handleSelectTab('hub')}>
            <span className="mobile-brand-kicker">Серый Ястреб</span>
            <strong>{activeTab === 'hub' ? 'Хроники Оэрта' : currentTabMeta?.title ?? 'Хроники Оэрта'}</strong>
          </div>
        </div>

        <div className="mobile-top-actions">
          <button
            type="button"
            className="btn-icon"
            onClick={() => setGlobalSearchOpen(true)}
            aria-label="Поиск"
          >
            <Search size={18} />
          </button>
          {isDm && (
            <button
              type="button"
              className="btn-icon"
              onClick={() => setDmScreenOpen(true)}
              aria-label="Ширма Мастера"
            >
              <Shield size={18} />
            </button>
          )}
          <button
            type="button"
            className="btn-icon"
            onClick={toggleTheme}
            aria-label="Сменить тему"
          >
            {theme === 'cyberpunk' ? (
              <Sun size={18} />
            ) : theme === 'parchment' ? (
              <Heart size={18} />
            ) : (
              <Moon size={18} />
            )}
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={() => setLoginModalOpen(true)}
            aria-label="Авторизация"
          >
            <RoleIcon size={18} />
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={() => setDrawerOpen(true)}
            aria-label="Открыть меню"
          >
            <Menu size={18} />
          </button>
        </div>
      </header>

      {/* Mobile Slide-Out Drawer */}
      {drawerOpen && (
        <div className="mobile-drawer-overlay" onClick={() => setDrawerOpen(false)}>
          <div className="mobile-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-drawer-header">
              <span className="badge">
                <RoleIcon size={14} />
                {roleLabel} ({role})
              </span>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setDrawerOpen(false)}
                aria-label="Закрыть меню"
              >
                <X size={18} />
              </button>
            </div>

            <button
              type="button"
              className={`mobile-drawer-item ${activeTab === 'hub' ? 'active' : ''}`}
              onClick={() => handleSelectTab('hub')}
            >
              <Compass size={18} />
              Хаб кампании
            </button>

            {visibleTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`mobile-drawer-item ${activeTab === tab.id ? 'active' : ''}`}
                  onClick={() => handleSelectTab(tab.id)}
                >
                  <Icon size={18} />
                  {tab.title}
                </button>
              );
            })}

            <div className="ttg-rail-divider" style={{ width: '100%', margin: '8px 0' }} />

            <button
              type="button"
              className="mobile-drawer-item"
              onClick={() => {
                setDrawerOpen(false);
                setGlobalSearchOpen(true);
              }}
            >
              <Search size={18} />
              Быстрый поиск (Ctrl+K)
            </button>

            {isDm && (
              <button
                type="button"
                className="mobile-drawer-item"
                onClick={() => {
                  setDrawerOpen(false);
                  setDmScreenOpen(true);
                }}
              >
                <Shield size={18} />
                Ширма Мастера
              </button>
            )}

            <button
              type="button"
              className="mobile-drawer-item"
              onClick={() => {
                setDrawerOpen(false);
                setLoginModalOpen(true);
              }}
            >
              <LogIn size={18} />
              Сменить роль / Вход
            </button>
          </div>
        </div>
      )}

      {/* Impersonation Banner */}
      {isImpersonating && impersonatedAccount && (
        <div className="impersonate-banner" role="status">
          <div className="impersonate-banner-info">
            <Eye size={18} />
            <span>
              Предпросмотр глазами игрока: <strong>{impersonatedAccount.displayName}</strong> (@{impersonatedAccount.username})
            </span>
          </div>
          <button
            type="button"
            className="btn btn-gold btn-sm"
            onClick={stopImpersonating}
          >
            Вернуться в режим Мастера
          </button>
        </div>
      )}

      <main className="app-main">{children}</main>

      {theme === 'pony' && (
        <img
          src="/themes/pony/pony_mascot.jpg"
          alt=""
          aria-hidden="true"
          className="pony-corner-mascot"
        />
      )}
    </div>
  );
}
