import { canAccessTab } from '@greyhawk/shared';
import {
  Compass,
  Crown,
  Heart,
  LogIn,
  Moon,
  Sun,
  UserCheck,
  UserRound
} from 'lucide-react';
import { APP_TABS } from '../config/tabs';
import { useEffectiveViewer } from '../hooks/useAuth';
import { useUiStore } from '../stores/uiStore';

export function HubView() {
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const setLoginModalOpen = useUiStore((s) => s.setLoginModalOpen);

  const { isDm, viewer } = useEffectiveViewer();
  const visibleTabs = APP_TABS.filter((tab) => canAccessTab(tab.id, viewer, isDm));

  const roleBadge = isDm ? (
    <span className="badge badge-dm">
      <Crown size={14} />
      Мастер
    </span>
  ) : viewer ? (
    <span className="badge badge-player">
      <UserCheck size={14} />
      {viewer.displayName}
      {viewer.characterName ? ` (${viewer.characterName})` : ''}
    </span>
  ) : (
    <span className="badge">
      <UserRound size={14} />
      Гость
    </span>
  );

  return (
    <div className="hub-shell">
      <section className="hub-header">
        <div className="hub-title-group">
          <div className="hub-brand-logo" style={theme === 'pony' ? { padding: 0, overflow: 'hidden' } : undefined}>
            {theme === 'pony' ? (
              <img
                src="/themes/pony/pony_mascot.jpg"
                alt="Май Литл Пони"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              <Compass size={28} />
            )}
          </div>
          <div>
            <h1 className="hub-title">Серый Ястреб</h1>
            <p className="hub-subtitle">Хроники Оэрта — рабочий стол кампании D&amp;D 5e</p>
          </div>
        </div>

        <div className="hub-actions">
          {roleBadge}
          <button type="button" className="btn" onClick={toggleTheme}>
            {theme === 'cyberpunk' ? (
              <Sun size={16} />
            ) : theme === 'parchment' ? (
              <Heart size={16} />
            ) : (
              <Moon size={16} />
            )}
            {theme === 'cyberpunk' ? 'Пергамент' : theme === 'parchment' ? 'Май Литл Пони' : 'Киберпанк'}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setLoginModalOpen(true)}>
            <LogIn size={16} />
            Вход / Аккаунт
          </button>
        </div>
      </section>

      <section className="hub-grid" aria-label="Разделы кампании">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className="hub-card"
              onClick={() => setActiveTab(tab.id)}
            >
              <div className="hub-card-top">
                <span className="hub-card-icon">
                  <Icon size={20} />
                </span>
                <span className="badge">{tab.shortTitle}</span>
              </div>
              <h2 className="hub-card-title">{tab.title}</h2>
              <p className="hub-card-desc">{tab.description}</p>
            </button>
          );
        })}
      </section>
    </div>
  );
}
