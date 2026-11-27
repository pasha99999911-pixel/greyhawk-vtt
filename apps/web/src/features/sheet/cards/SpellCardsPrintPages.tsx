import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SpellCardItem } from '@greyhawk/shared';
import { Clock, Hourglass, Printer, Ruler, Sprout, Trash2, X } from 'lucide-react';
import {
  buildCardEntries,
  type SpellCardBlock,
  type SpellCardPartEntry
} from './spellCardSlicer';
import '../../../styles/spell-cards.css';

function renderInlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const regex = /\*\*([^*]+)\*\*|\*([^*\n]+)\*/g;
  let last = 0;
  let idx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      nodes.push(text.slice(last, match.index));
    }
    if (match[1] !== undefined) {
      nodes.push(<strong key={`b-${idx++}`}>{match[1]}</strong>);
    } else if (match[2] !== undefined) {
      nodes.push(<em key={`i-${idx++}`}>{match[2]}</em>);
    }
    last = regex.lastIndex;
  }

  if (last < text.length) {
    nodes.push(text.slice(last));
  }
  return nodes;
}

function renderCardBlocks(blocks: SpellCardBlock[]): ReactNode[] {
  const elements: ReactNode[] = [];
  let bulletAcc: SpellCardBlock[] = [];
  let keyIdx = 0;

  const flushBullets = () => {
    if (bulletAcc.length === 0) return;
    elements.push(
      <ul key={`ul-${keyIdx++}`} className="lss-sc-bullets">
        {bulletAcc.map((b, i) => (
          <li key={i}>{renderInlineMarkdown(b.text)}</li>
        ))}
      </ul>
    );
    bulletAcc = [];
  };

  for (const block of blocks) {
    if (block.type === 'bullet') {
      bulletAcc.push(block);
    } else {
      flushBullets();
      if (block.type === 'higher') {
        elements.push(
          <p key={`h-${keyIdx++}`} className="lss-sc-higher">
            <strong>На высоких кругах.</strong> {renderInlineMarkdown(block.text)}
          </p>
        );
      } else {
        elements.push(<p key={`p-${keyIdx++}`}>{renderInlineMarkdown(block.text)}</p>);
      }
    }
  }
  flushBullets();
  return elements;
}

interface SpellCardArticleProps {
  entry: SpellCardPartEntry;
  selectable?: boolean;
  checked?: boolean;
  onToggleSelect?: (ref: string) => void;
}

function SpellCardArticle({
  entry,
  selectable = false,
  checked = true,
  onToggleSelect
}: SpellCardArticleProps) {
  const { sp, blocks, partIdx, totalParts } = entry;
  const footerLeft = sp.en ? `${sp.school} | ${sp.en}` : sp.school;

  return (
    <article
      className={`lss-spellcard ${selectable ? 'is-selectable' : ''} ${selectable && !checked ? 'is-unchecked' : ''}`}
      data-spell-ref={sp.ref}
      data-card-part={partIdx}
    >
      <span className="lss-sc-crop is-tl" aria-hidden="true" />
      <span className="lss-sc-crop is-tr" aria-hidden="true" />
      <span className="lss-sc-crop is-bl" aria-hidden="true" />
      <span className="lss-sc-crop is-br" aria-hidden="true" />

      {selectable && (
        <label className="lss-sc-select-pill no-print" title="Включить в печать карточек">
          <input
            type="checkbox"
            checked={checked}
            onChange={() => onToggleSelect?.(sp.ref)}
          />
          <span>На печать</span>
        </label>
      )}

      <div className="lss-sc-container">
        <div className="lss-sc-header">
          <span className="lss-sc-level">{sp.level === 0 ? 'З' : sp.level}</span>
          <h4 className="lss-sc-title">{sp.name}</h4>
          {totalParts > 1 && (
            <span className="lss-sc-part">
              {partIdx}/{totalParts}
            </span>
          )}
        </div>

        <div className="lss-sc-info">
          {sp.concentration && (
            <span className="lss-sc-badge is-conc" title="Концентрация">
              К
            </span>
          )}
          {sp.ritual && (
            <span className="lss-sc-badge is-rit" title="Ритуал">
              Р
            </span>
          )}
          <span className="lss-sc-tag" title="Время сотворения">
            <Hourglass size={8} />
            <span>{sp.castingTime}</span>
          </span>
          <span className="lss-sc-tag" title="Дистанция">
            <Ruler size={8} />
            <span>{sp.range}</span>
          </span>
          <span className="lss-sc-tag" title="Длительность">
            <Clock size={8} />
            <span>{sp.duration}</span>
          </span>
        </div>

        <div className="lss-sc-text">{renderCardBlocks(blocks)}</div>

        <div className="lss-sc-footer">
          {sp.components && (
            <div className="lss-sc-comp">
              <Sprout size={8} />
              <span>{sp.components}</span>
            </div>
          )}
          <div className="lss-sc-footer-bottom">
            <span className="lss-sc-school-en">{footerLeft}</span>
            {sp.source && <span className="lss-sc-src">{sp.source}</span>}
          </div>
        </div>
      </div>
    </article>
  );
}

export interface SpellCardsPrintPagesProps {
  spells: SpellCardItem[];
  startPageNum?: number;
  pageTitle?: string;
  selectable?: boolean;
  excludedRefs?: ReadonlySet<string>;
  onToggleSelect?: (ref: string) => void;
  isIsolated?: boolean;
}

export function SpellCardsPrintPages({
  spells,
  startPageNum = 5,
  pageTitle,
  selectable = false,
  excludedRefs,
  onToggleSelect,
  isIsolated = false
}: SpellCardsPrintPagesProps) {
  const entries = useMemo(() => buildCardEntries(spells), [spells]);

  if (entries.length === 0) {
    return null;
  }

  const pages: SpellCardPartEntry[][] = [];
  for (let i = 0; i < entries.length; i += 9) {
    pages.push(entries.slice(i, i + 9));
  }

  return (
    <>
      {pages.map((slice, pageIdx) => {
        const pageNum = startPageNum + pageIdx;
        return (
          <div
            key={`sc-page-${pageNum}`}
            className={`lss-classic-page lss-classic-spellcards-page ${isIsolated ? 'is-isolated-sc' : ''}`}
            data-page={pageNum}
          >
            {pageTitle && pageIdx === 0 && (
              <div className="lss-sc-page-banner no-print">{pageTitle}</div>
            )}
            <div className="lss-spellcards-grid">
              {slice.map((entry, cardIdx) => (
                <Fragment key={`${entry.sp.ref}-${entry.partIdx}-${cardIdx}`}>
                  <SpellCardArticle
                    entry={entry}
                    selectable={selectable}
                    checked={excludedRefs ? !excludedRefs.has(entry.sp.ref) : true}
                    onToggleSelect={onToggleSelect}
                  />
                </Fragment>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}

export interface SpellCardsPreviewModalProps {
  open: boolean;
  spells: SpellCardItem[];
  title?: string;
  onClose: () => void;
  onClearSelection?: () => void;
}

export function SpellCardsPreviewModal({
  open,
  spells,
  title = 'Карточки заклинаний LSS (63×88 мм)',
  onClose,
  onClearSelection
}: SpellCardsPreviewModalProps) {
  const [printingIsolated, setPrintingIsolated] = useState(false);

  const entries = useMemo(() => (open || printingIsolated ? buildCardEntries(spells) : []), [
    open,
    printingIsolated,
    spells
  ]);
  const pagesCount = Math.ceil(entries.length / 9);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!printingIsolated) return;
    document.body.classList.add('printing-spellcards-only');

    const cleanup = () => {
      document.body.classList.remove('printing-spellcards-only');
      setPrintingIsolated(false);
    };

    window.addEventListener('afterprint', cleanup, { once: true });
    const timer = window.setTimeout(() => {
      try {
        window.print();
      } catch {
        cleanup();
      }
    }, 80);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', cleanup);
      document.body.classList.remove('printing-spellcards-only');
    };
  }, [printingIsolated]);

  const portalStage =
    printingIsolated && typeof document !== 'undefined'
      ? createPortal(
          <div id="spellcards-print-stage" className="spellcards-print-stage">
            <SpellCardsPrintPages spells={spells} startPageNum={1} isIsolated />
          </div>,
          document.body
        )
      : null;

  if (!open) return portalStage;

  return (
    <>
      {portalStage}
      <div className="modal-overlay" onClick={onClose}>
        <div
          className="modal-dialog"
          style={{ width: 'min(920px, 100%)' }}
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h2 className="modal-title">
              <Printer size={20} />
              {title}
            </h2>
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
              <X size={18} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="lss-sc-preview-bar">
              <div className="lss-sc-preview-meta">
                <span>
                  Заклинаний: <strong>{spells.length}</strong>
                </span>
                <span>
                  Карточек (с переносом длинных): <strong>{entries.length}</strong>
                </span>
                <span>
                  Листов A4 (3×3): <strong>{pagesCount}</strong>
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {onClearSelection && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      onClearSelection();
                      onClose();
                    }}
                  >
                    <Trash2 size={14} />
                    Очистить выбор
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={entries.length === 0}
                  onClick={() => setPrintingIsolated(true)}
                >
                  <Printer size={14} />
                  Печать / PDF ({entries.length})
                </button>
              </div>
            </div>

            <div className="lss-sc-preview-scroll">
              {entries.length === 0 ? (
                <p className="sheet-muted">Выберите хотя бы одно заклинание для печати карточек.</p>
              ) : (
                <SpellCardsPrintPages spells={spells} startPageNum={1} isIsolated />
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
