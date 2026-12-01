import { Award, Backpack, ScrollText, Shield, Skull, Sparkles, Users } from 'lucide-react';
import { useUiStore } from '../../stores/uiStore';
import { BestiaryView } from './BestiaryView';
import { CompendiumEntriesView } from './CompendiumEntriesView';
import { FeatsView } from './FeatsView';
import { SpellsGrimoireView } from './SpellsGrimoireView';

export function MechanicsHubView() {
  const subTab = useUiStore((s) => s.mechanicsSubTab);
  const setSubTab = useUiStore((s) => s.setMechanicsSubTab);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div className="mech-subtabs" role="tablist" aria-label="Разделы справочника">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'bestiary'}
          className={`btn ${subTab === 'bestiary' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('bestiary')}
        >
          <Skull size={16} />
          Бестиарий
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'spells'}
          className={`btn ${subTab === 'spells' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('spells')}
        >
          <Sparkles size={16} />
          Гримуар заклинаний
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'feats'}
          className={`btn ${subTab === 'feats' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('feats')}
        >
          <Award size={16} />
          Черты
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'races'}
          className={`btn ${subTab === 'races' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('races')}
        >
          <Users size={16} />
          Расы
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'classes'}
          className={`btn ${subTab === 'classes' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('classes')}
        >
          <Shield size={16} />
          Классы
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'backgrounds'}
          className={`btn ${subTab === 'backgrounds' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('backgrounds')}
        >
          <ScrollText size={16} />
          Предыстории
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'equipment'}
          className={`btn ${subTab === 'equipment' ? 'btn-primary' : ''}`}
          onClick={() => setSubTab('equipment')}
        >
          <Backpack size={16} />
          Снаряжение
        </button>
      </div>

      {subTab === 'bestiary' && <BestiaryView />}
      {subTab === 'spells' && <SpellsGrimoireView />}
      {subTab === 'feats' && <FeatsView />}
      {subTab === 'races' && <CompendiumEntriesView category="race" />}
      {subTab === 'classes' && <CompendiumEntriesView category="class" />}
      {subTab === 'backgrounds' && <CompendiumEntriesView category="background" />}
      {subTab === 'equipment' && <CompendiumEntriesView category="equipment" />}
    </div>
  );
}
