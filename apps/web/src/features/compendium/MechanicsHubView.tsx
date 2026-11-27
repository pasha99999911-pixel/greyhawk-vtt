import { Award, Skull, Sparkles } from 'lucide-react';
import { useUiStore } from '../../stores/uiStore';
import { BestiaryView } from './BestiaryView';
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
      </div>

      {subTab === 'bestiary' && <BestiaryView />}
      {subTab === 'spells' && <SpellsGrimoireView />}
      {subTab === 'feats' && <FeatsView />}
    </div>
  );
}
