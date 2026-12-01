import { useEffect, useMemo, useState } from 'react';
import type { CharacterRecord, DerivedSheet } from '@greyhawk/shared';
import { Layers, Printer, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { SpellIndex } from '../../../lib/formatters';
import {
  SpellCardsPreviewModal,
  SpellCardsPrintPages
} from '../cards/SpellCardsPrintPages';
import type { SheetModalState } from '../sheetHelpers';
import type { SheetSpellEntry } from '../useCharacterSheet';
import {
  getClassicBlockDefaultTitle,
  getClassicBlocksByPage,
  isClassicBlockHidden,
  resetClassicLayout,
  setClassicBlockTitle,
  toggleClassicBlock
} from './classicBlocks';
import { ClassicInventoryPages } from './ClassicInventoryPages';
import { ClassicPage1 } from './ClassicPage1';
import { ClassicPages2to4 } from './ClassicPages2to4';
import '../../../styles/sheet-classic.css';

type PageFilter = 'all' | 1 | 2 | 3 | 4 | 'inv1' | 'inv2' | 5;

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
  const [includeInventoryPages, setIncludeInventoryPages] = useState(false);
  const [includeSpellCards, setIncludeSpellCards] = useState(false);
  const [excludedRefs, setExcludedRefs] = useState<Set<string>>(() => new Set());
  const [cardsPreviewOpen, setCardsPreviewOpen] = useState(false);
  const [blocksModalOpen, setBlocksModalOpen] = useState(false);

  const hiddenCount = char.lss.data.classicLayout?.hiddenBlocks?.length ?? 0;
  const renamedCount = Object.keys(char.lss.data.classicLayout?.customTitles ?? {}).length;
  const customizedCount = hiddenCount + renamedCount;

  useEffect(() => {
    if (!blocksModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBlocksModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [blocksModalOpen]);

  const allSpellCards = useMemo(() => resolvedSpells.map((s) => s.card), [resolvedSpells]);
  const selectedSpellCards = useMemo(
    () => allSpellCards.filter((sp) => !excludedRefs.has(sp.ref)),
    [allSpellCards, excludedRefs]
  );

  const showPage = (num: 1 | 2 | 3 | 4) => pageFilter === 'all' || pageFilter === num;
  const showInv1 = pageFilter === 'inv1' || (pageFilter === 'all' && includeInventoryPages);
  const showInv2 = pageFilter === 'inv2' || (pageFilter === 'all' && includeInventoryPages);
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
    if (pageFilter !== 'all' && pageFilter !== 'inv1' && pageFilter !== 'inv2') {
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
              { id: 'inv1', label: 'Инв. 1' },
              { id: 'inv2', label: 'Инв. 2' },
              ...(allSpellCards.length > 0 ? [{ id: 5 as PageFilter, label: 'Карточки' }] : [])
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

          <label className="sheet-check-row" style={{ fontSize: '0.82rem' }}>
            <input
              type="checkbox"
              checked={includeInventoryPages}
              onChange={(e) => setIncludeInventoryPages(e.target.checked)}
            />
            <span>Лист инвентаря (2 стр. A4)</span>
          </label>

          {editable && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setBlocksModalOpen(true)}
              title="Показать, скрыть или переименовать окна классического листа A4"
            >
              <SlidersHorizontal size={14} />
              Настройка блоков{customizedCount > 0 ? ` (${customizedCount})` : ''}
            </button>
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

        <ClassicInventoryPages
          char={char}
          derived={derived}
          editable={editable}
          spellIndex={spellIndex}
          showInv1={showInv1}
          showInv2={showInv2}
          updateChar={updateChar}
          onOpenModal={onOpenModal}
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

      {blocksModalOpen && (
        <div className="modal-overlay no-print" onClick={() => setBlocksModalOpen(false)}>
          <div
            className="modal-card lss-blocks-modal-card"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Настройка блоков классического листа"
          >
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <SlidersHorizontal size={18} />
                <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Настройка блоков листа A4</h3>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Закрыть"
                onClick={() => setBlocksModalOpen(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Отключите ненужные окна — соседние блоки автоматически растянутся на освободившееся место (в том числе при печати A4). Оставьте поле названия пустым, чтобы вернуть стандартный заголовок.
            </div>

            <div className="lss-blocks-modal-body">
              {([1, 2, 3, 4] as const).map((pageNum) => {
                const pageBlocks = getClassicBlocksByPage(pageNum);
                return (
                  <div key={pageNum} className="lss-blocks-page-group">
                    <div className="lss-blocks-page-title">Страница {pageNum}</div>
                    {pageBlocks.map((block) => {
                      const hidden = isClassicBlockHidden(char, block.id);
                      const defaultTitle = getClassicBlockDefaultTitle(block, derived.sheetEdition);
                      const customTitle =
                        char.lss.data.classicLayout?.customTitles?.[block.id] ?? '';
                      const canRename = block.renamable !== false;

                      return (
                        <div
                          key={block.id}
                          className={`lss-blocks-row ${hidden ? 'is-hidden' : ''}`}
                          data-settings-block-id={block.id}
                        >
                          <label className="lss-blocks-row-check" title={hidden ? 'Показать блок' : 'Скрыть блок'}>
                            <input
                              type="checkbox"
                              checked={!hidden}
                              disabled={!editable}
                              onChange={() =>
                                updateChar(
                                  (c) => {
                                    toggleClassicBlock(c, block.id);
                                  },
                                  { immediate: true }
                                )
                              }
                            />
                          </label>

                          <div className="lss-blocks-row-main">
                            {canRename ? (
                              <input
                                type="text"
                                className="lss-blocks-title-inp"
                                value={customTitle}
                                placeholder={defaultTitle}
                                disabled={!editable}
                                aria-label={`Название блока ${block.settingsLabel ?? defaultTitle}`}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  updateChar((c) => {
                                    setClassicBlockTitle(c, block.id, val);
                                  });
                                }}
                              />
                            ) : (
                              <div className="lss-blocks-title-static">{defaultTitle}</div>
                            )}
                            {block.settingsLabel && (
                              <span className="lss-blocks-row-hint">{block.settingsLabel}</span>
                            )}
                          </div>

                          <div>
                            {canRename && customTitle && editable && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                title="Вернуть стандартное название"
                                aria-label={`Сбросить название блока ${defaultTitle}`}
                                onClick={() =>
                                  updateChar(
                                    (c) => {
                                      setClassicBlockTitle(c, block.id, '');
                                    },
                                    { immediate: true }
                                  )
                                }
                              >
                                <RotateCcw size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <div
              className="modal-footer"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}
            >
              <button
                type="button"
                className="btn btn-sm"
                disabled={!editable || customizedCount === 0}
                onClick={() =>
                  updateChar(
                    (c) => {
                      resetClassicLayout(c);
                    },
                    { immediate: true }
                  )
                }
              >
                <RotateCcw size={14} />
                Сбросить всё по умолчанию
              </button>

              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setBlocksModalOpen(false)}
              >
                Готово
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
