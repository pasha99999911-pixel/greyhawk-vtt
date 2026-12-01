import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { canAccessTab } from '@greyhawk/shared';
import { ShieldAlert } from 'lucide-react';
import { BlackwallCanvas } from './components/BlackwallCanvas';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { HubView } from './components/HubView';
import { NavigationShell } from './components/NavigationShell';
import { ToastBanner } from './components/ToastBanner';
import { APP_TABS } from './config/tabs';
import { AccountsAdminPanel } from './features/auth/AccountsAdminPanel';
import { RoleLoginModal } from './features/auth/RoleLoginModal';
import { MechanicsHubView } from './features/compendium/MechanicsHubView';
import { SpellModal } from './features/compendium/SpellModal';
import { LoreHubView } from './features/lore/LoreHubView';
import { GreyhawkMapView } from './features/map/GreyhawkMapView';
import { CalendarWeatherView } from './features/calendar/CalendarWeatherView';
import { PartyPortalView } from './features/party/PartyPortalView';
import { CombatTrackerView } from './features/combat/CombatTrackerView';
import { DicePanel } from './features/combat/DicePanel';
import { DmScreenModal } from './features/combat/DmScreenModal';
import { PlotView } from './features/plot/PlotView';
import { CharacterSheetView } from './features/sheet/CharacterSheetView';
import { useEffectiveViewer } from './hooks/useAuth';
import { initSocketListeners } from './lib/socket';
import { useUiStore } from './stores/uiStore';

export function App() {
  const queryClient = useQueryClient();
  const activeTab = useUiStore((s) => s.activeTab);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const { isDm, viewer, isLoading } = useEffectiveViewer();

  useEffect(() => {
    initSocketListeners(queryClient);
  }, [queryClient]);

  const tabMeta = APP_TABS.find((t) => t.id === activeTab);
  const hasAccess = canAccessTab(activeTab, viewer, isDm);

  const renderContent = () => {
    if (activeTab === 'hub') {
      return <HubView />;
    }

    if (!isLoading && !hasAccess) {
      return (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'flex-start' }}>
          <div className="badge badge-dm">
            <ShieldAlert size={14} />
            Доступ ограничен
          </div>
          <p>У вашей текущей роли нет доступа к разделу «{tabMeta?.title ?? activeTab}».</p>
          <button type="button" className="btn btn-primary" onClick={() => setActiveTab('hub')}>
            Вернуться в Хаб
          </button>
        </div>
      );
    }

    if (activeTab === 'accounts') {
      return <AccountsAdminPanel />;
    }

    if (activeTab === 'mechanics') {
      return <MechanicsHubView />;
    }

    if (activeTab === 'lore') {
      return <LoreHubView />;
    }

    if (activeTab === 'party') {
      return <PartyPortalView />;
    }

    if (activeTab === 'map') {
      return <GreyhawkMapView />;
    }

    if (activeTab === 'calendar') {
      return <CalendarWeatherView />;
    }

    if (activeTab === 'combat') {
      return <CombatTrackerView />;
    }

    if (activeTab === 'plot') {
      return <PlotView />;
    }

    if (activeTab === 'dice') {
      return <DicePanel />;
    }

    if (activeTab === 'sheet') {
      return <CharacterSheetView />;
    }

    const Icon = tabMeta?.icon;
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {Icon && <Icon size={22} />}
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.35rem', color: 'var(--text-main)' }}>
            {tabMeta?.title ?? activeTab}
          </h1>
        </div>
        <p style={{ color: 'var(--text-muted)' }}>
          {tabMeta?.description ?? 'Модуль находится в разработке.'}
        </p>
        <span className="badge">Скоро в Фазе 3 / Фазе 4</span>
        <button type="button" className="btn btn-primary" onClick={() => setActiveTab('hub')}>
          Назад в Хаб
        </button>
      </div>
    );
  };

  return (
    <>
      <BlackwallCanvas />
      <NavigationShell>{renderContent()}</NavigationShell>
      <RoleLoginModal />
      <SpellModal />
      <GlobalSearchModal />
      <DmScreenModal />
      <ToastBanner />
    </>
  );
}
