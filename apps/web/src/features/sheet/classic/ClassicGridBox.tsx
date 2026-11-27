import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { CharacterRecord, DerivedSheet, TiptapDoc } from '@greyhawk/shared';
import { Pencil } from 'lucide-react';
import type { SpellIndex } from '../../../lib/formatters';
import {
  getTextBlockFontSize,
  setTextBlockDoc,
  setTextBlockFontSize,
  stepResourceInChar,
  type SheetModalState
} from '../sheetHelpers';
import { LssRichEditor } from '../tiptap';

export interface ClassicGridPaperProps {
  char: CharacterRecord;
  derived: DerivedSheet;
  blockKey: string;
  titleForRoll?: string;
  twoCol?: boolean;
  editable: boolean;
  spellIndex: SpellIndex;
  updateChar: (mutator: (c: CharacterRecord) => void, opts?: { immediate?: boolean }) => void;
  onRoll: (formula: string, label?: string) => void;
}

export function ClassicGridPaper({
  char,
  derived,
  blockKey,
  titleForRoll,
  twoCol = false,
  editable,
  spellIndex,
  updateChar,
  onRoll
}: ClassicGridPaperProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const [isOverflow, setIsOverflow] = useState(false);

  const fontSize = getTextBlockFontSize(char, blockKey, 11);

  const measureLayout = useCallback(() => {
    const paper = paperRef.current;
    const surf = surfaceRef.current;
    if (!paper) return;

    if (twoCol && surf && paper.clientHeight > 20) {
      const cols = parseInt(window.getComputedStyle(surf).columnCount, 10) || 1;
      if (cols > 1) {
        surf.classList.add('is-auto-cols');
        if (paper.scrollWidth > paper.clientWidth + 2) {
          surf.classList.remove('is-auto-cols');
        }
      } else {
        surf.classList.remove('is-auto-cols');
      }
    }

    const overflow = paper.clientHeight > 20 && paper.scrollHeight > paper.clientHeight + 3;
    setIsOverflow(overflow);
  }, [twoCol]);

  useEffect(() => {
    measureLayout();
    const raf = window.requestAnimationFrame(measureLayout);

    const paper = paperRef.current;
    if (!paper) return () => window.cancelAnimationFrame(raf);

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureLayout) : null;
    ro?.observe(paper);

    const mo =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            window.requestAnimationFrame(measureLayout);
          })
        : null;
    mo?.observe(paper, { childList: true, subtree: true, characterData: true });

    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [measureLayout, fontSize, char.lss.data.text?.[blockKey]]);

  const handleChangeDoc = (doc: TiptapDoc) => {
    if (!editable) return;
    updateChar((c) => {
      setTextBlockDoc(c, blockKey, doc);
    });
  };

  const handleStepRes = (rid: string, delta: number) => {
    if (!editable) return;
    updateChar(
      (c) => {
        stepResourceInChar(c, derived, rid, delta);
      },
      { immediate: true }
    );
  };

  const stepFont = (delta: number) => {
    if (!editable) return;
    updateChar((c) => {
      setTextBlockFontSize(c, blockKey, fontSize + delta);
    });
  };

  return (
    <div
      ref={wrapRef}
      className={`lss-paper-wrap ${isOverflow ? 'is-overflow' : ''}`}
      data-wrap-block={blockKey}
    >
      <div
        ref={paperRef}
        className="lss-grid-paper"
        data-paper-block={blockKey}
        style={{ fontSize: `${fontSize}px` }}
      >
        <div
          ref={surfaceRef}
          className={`lss-text-surface lss-text-body ${twoCol ? 'is-2col' : ''}`}
          data-inline-block={blockKey}
        >
          <LssRichEditor
            value={char.lss.data.text?.[blockKey]}
            onChange={handleChangeDoc}
            derived={derived}
            spellIndex={spellIndex}
            rollLabelPrefix={titleForRoll}
            readOnly={!editable}
            fontSize="inherit"
            onStepResource={handleStepRes}
            onRoll={onRoll}
          />
        </div>
      </div>

      {editable && (
        <div className="lss-font-stepper no-print" contentEditable={false}>
          <span
            className="lss-overflow-pill"
            title="Текст не помещается в рамку при печати A4 — уменьшите шрифт (-) или сократите текст"
          >
            !
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              stepFont(1);
            }}
            title="Увеличить шрифт (+)"
          >
            +
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              stepFont(-1);
            }}
            title="Уменьшить шрифт (-)"
          >
            &minus;
          </button>
        </div>
      )}
    </div>
  );
}

export interface ClassicFrameBoxProps {
  title?: string;
  corner?: 'tl' | 'tr' | 'bl' | 'br';
  extraHeadLeft?: ReactNode;
  extraHeadRight?: ReactNode;
  extraClass?: string;
  blockKey?: string;
  twoCol?: boolean;
  footer?: ReactNode;
  children?: ReactNode;
  char?: CharacterRecord;
  derived?: DerivedSheet;
  editable?: boolean;
  spellIndex?: SpellIndex;
  updateChar?: (mutator: (c: CharacterRecord) => void, opts?: { immediate?: boolean }) => void;
  onOpenModal?: (modal: SheetModalState) => void;
  onRoll?: (formula: string, label?: string) => void;
}

export function ClassicFrameBox({
  title,
  corner,
  extraHeadLeft,
  extraHeadRight,
  extraClass = '',
  blockKey,
  twoCol = false,
  footer,
  children,
  char,
  derived,
  editable = false,
  spellIndex,
  updateChar,
  onOpenModal,
  onRoll
}: ClassicFrameBoxProps) {
  return (
    <div
      className={`lss-fbox ${extraClass}`.trim()}
      data-corner={corner}
      data-text-block={blockKey}
    >
      {title && (
        <div className="lss-fhead">
          <span className="lss-fhead-side is-left">{extraHeadLeft}</span>
          <span className="lss-fhead-title">{title}</span>
          <span className="lss-fhead-side is-right">
            {extraHeadRight}
            {blockKey && editable && onOpenModal && (
              <button
                type="button"
                className="lss-c-head-btn no-print"
                title="Расширенный редактор (ресурсы, формулы, спойлеры)"
                onClick={() => onOpenModal({ type: 'richBlock', blockKey })}
              >
                <Pencil size={11} />
              </button>
            )}
          </span>
        </div>
      )}

      {blockKey && char && derived && spellIndex && updateChar && onRoll ? (
        <>
          <ClassicGridPaper
            char={char}
            derived={derived}
            blockKey={blockKey}
            titleForRoll={title}
            twoCol={twoCol}
            editable={editable}
            spellIndex={spellIndex}
            updateChar={updateChar}
            onRoll={onRoll}
          />
          {footer}
        </>
      ) : (
        <div className="lss-fbox-inner">
          {children}
          {footer}
        </div>
      )}
    </div>
  );
}
