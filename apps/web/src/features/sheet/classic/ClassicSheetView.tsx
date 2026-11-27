import { useMemo, useState } from 'react';
import type { CharacterRecord, DerivedSheet } from '@greyhawk/shared';
import { Layers, Printer } from 'lucide-react';
import type { SpellIndex } from '../../../lib/formatters';
import {
  SpellCardsPreviewModal,
  SpellCardsPrintPages
} from '../cards/SpellCardsPrintPages';
import type { SheetModalState } from '../sheetHelpers';
import type { SheetSpellEntry } from '../useCharacterSheet';
import { ClassicPage1 } from './ClassicPage1';
import { ClassicPages2to4 } from './ClassicPages2to4';
import '../../../styles/sheet-classic.css';

type PageFilter = 'all' | 1 | 2 | 3 | 4 | 5;

interface ClassicSheetViewProps {
  char: CharacterRecord;
  derived: DerivedSheet;
  avatarUrl: string | null;
  editable: boolean;
  isDm: boolean;
  spellIndex: SpellIndex;
  resolvedSpells: SheetSpellEntry[];
  updateChar: (mutator: (c: CharacterRecord) => void, opts?: { immediate?: boolean }) => void;
  onOpenModal: (modal: SheetModalState) => void;
  onUploadPortrait: (file: File) => void;
  onRoll: (formula: string, label?: string) => void;
}

export function ClassicSheetView({
  char,
  derived,
  avatarUrl,
  editable,
  isDm,
  spellIndex,
  resolvedSpells,
  updateChar,
  onOpenModal,
  onUploadPortrait,
  onRoll
}: ClassicSheetViewProps) {
  const [pageFilter, setPageFilter] = useState<PageFilter>('all');
  const [includeSpellCards, setIncludeSpellCards] = useState(false);
  const [excludedRefs, setExcludedRefs] = useState<Set<string>>(() => new Set());
  const [cardsPreviewOpen, setCardsPreviewOpen] = useState(false);

  const allSpellCards = useMemo(() => resolvedSpells.map((s) => s.card), [resolvedSpells]);
  const selectedSpellCards = useMemo(
    () => allSpellCards.filter((sp) => !excludedRefs.has(sp.ref)),
    [allSpellCards, excludedRefs]
  );

  const showPage = (num: 1 | 2 | 3 | 4) => pageFilter === 'all' || pageFilter === num;
  const showSpellCardsSection =
    allSpellCards.length > 0 &&
    ((pageFilter === 'all' && includeSpellCards) || pageFilter === 5);

  const toggleCardRef = (ref: string) => {
    setExcludedRefs((prev) => {
      const next = new Set(prev);
      if (next.has(ref)) next.delete(ref);
      else next.add(ref);
      return next;
    });
  };

  const handlePrint = () => {
    if (pageFilter !== 'all') {
      setPageFilter('all');
      window.setTimeout(() => window.print(), 120);
    } else {
      window.print();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div className="lss-classic-page-bar no-print">
        <div className="sheet-seg-tabs">
          {(
            [
              { id: 'all', label: 'Все стр.' },
              { id: 1, label: 'Стр. 1' },
              { id: 2, label: 'Стр. 2' },
              { id: 3, label: 'Стр. 3' },
              { id: 4, label: 'Стр. 4' },
              ...(allSpellCards.length > 0 ? [{ id: 5 as PageFilter, label: 'Стр. 5+ Карточки' }] : [])
            ] as Array<{ id: PageFilter; label: string }>
          ).map((item) => (
            <button
              key={String(item.id)}
              type="button"
              className={`btn btn-sm ${pageFilter === item.id ? 'btn-primary' : ''}`}
              onClick={() => setPageFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
          {allSpellCards.length > 0 && (
            <>
              <label className="sheet-check-row" style={{ fontSize: '0.82rem' }}>
                <input
                  type="checkbox"
                  checked={includeSpellCards}
                  onChange={(e) => setIncludeSpellCards(e.target.checked)}
                />
                <span>Карточки 63×88 в лист (Стр. 5+)</span>
              </label>

              <button
                type="button"
                className="btn btn-sm"
                disabled={selectedSpellCards.length === 0}
                onClick={() => setCardsPreviewOpen(true)}
                title="Изолированная печать выбранных карточек 63×88 мм"
              >
                <Layers size={14} />
                Печать карточек ({selectedSpellCards.length})
              </button>
            </>
          )}

          <button type="button" className="btn btn-gold btn-sm" onClick={handlePrint}>
            <Printer size={15} />
            Печать / PDF (A4)
          </button>
        </div>
      </div>

      <div className="lss-classic-pages">
        {showPage(1) && (
          <ClassicPage1
            char={char}
            derived={derived}
            editable={editable}
            spellIndex={spellIndex}
            updateChar={updateChar}
            onOpenModal={onOpenModal}
            onRoll={onRoll}
          />
        )}

        <ClassicPages2to4
          char={char}
          derived={derived}
          avatarUrl={avatarUrl}
          editable={editable}
          isDm={isDm}
          spellIndex={spellIndex}
          resolvedSpells={resolvedSpells}
          showPage={(n) => showPage(n)}
          updateChar={updateChar}
          onOpenModal={onOpenModal}
          onUploadPortrait={onUploadPortrait}
          onRoll={onRoll}
        />

        {showSpellCardsSection && (
          <SpellCardsPrintPages
            spells={pageFilter === 5 ? allSpellCards : selectedSpellCards}
            startPageNum={5}
            pageTitle={`Карточки заклинаний: ${char.lss.data.name?.value || 'Персонаж'} (63×88 мм, 3×3)`}
            selectable={pageFilter === 5}
            excludedRefs={excludedRefs}
            onToggleSelect={toggleCardRef}
          />
        )}
      </div>

      <SpellCardsPreviewModal
        open={cardsPreviewOpen}
        spells={selectedSpellCards}
        title={`Карточки заклинаний — ${char.lss.data.name?.value || 'Персонаж'} (63×88 мм)`}
        onClose={() => setCardsPreviewOpen(false)}
      />
    </div>
  );
}
