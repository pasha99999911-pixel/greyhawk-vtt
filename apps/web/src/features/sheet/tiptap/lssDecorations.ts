import { Extension } from '@tiptap/react';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { normalizeDiceExpression } from '@greyhawk/shared';
import type { SpellIndex } from '../../../lib/formatters';

export const LSS_DECORATIONS_KEY = new PluginKey<DecorationSet>('lssAutoDecorations');

interface SpellTrieNode {
  children: Map<string, SpellTrieNode>;
  canonicalName?: string;
}

interface CachedSpellTrie {
  size: number;
  root: SpellTrieNode;
}

const spellTrieCache = new WeakMap<object, CachedSpellTrie>();

const WORD_CHAR_RE = /[\p{L}\p{N}_]/u;

const DICE_MATCH_RE =
  /(?<![\p{L}\p{N}_])(?:([+\-−–])\s*(\d+)\s*к\s+попаданию(?![\p{L}\p{N}_])|(\d{1,3}[dDкКдД]\d{1,3}(?:(?:kh|kl)\d{1,2})?(?:\s*[+\-−–]\s*(?:\d{1,3}[dDкКдД]\d{1,3}|\d{1,4}))*)(?![\p{L}\p{N}_]))/giu;

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && WORD_CHAR_RE.test(ch);
}

function normalizeSpellChar(ch: string): string {
  if (ch === '\u00A0' || ch === '\u202F') return ' ';
  return ch.toLowerCase();
}

function insertSpellIntoTrie(root: SpellTrieNode, normalizedKey: string, canonicalName: string): void {
  let node = root;
  for (let i = 0; i < normalizedKey.length; i += 1) {
    const ch = normalizedKey[i];
    let next = node.children.get(ch);
    if (!next) {
      next = { children: new Map() };
      node.children.set(ch, next);
    }
    node = next;
  }
  node.canonicalName = canonicalName;
}

function getSpellTrie(spellIndex: SpellIndex): SpellTrieNode {
  const cached = spellTrieCache.get(spellIndex);
  if (cached && cached.size === spellIndex.size) {
    return cached.root;
  }

  const root: SpellTrieNode = { children: new Map() };

  if (spellIndex instanceof Map) {
    for (const [rawKey, canonical] of spellIndex.entries()) {
      const normalizedKey = rawKey.trim().replace(/[\u00A0\u202F]/g, ' ').toLowerCase();
      if (normalizedKey.length < 3) continue;
      insertSpellIntoTrie(root, normalizedKey, canonical);
    }
  } else {
    for (const rawName of spellIndex.values()) {
      const normalizedKey = rawName.trim().replace(/[\u00A0\u202F]/g, ' ').toLowerCase();
      if (normalizedKey.length < 3) continue;
      insertSpellIntoTrie(root, normalizedKey, rawName);
    }
  }

  spellTrieCache.set(spellIndex, { size: spellIndex.size, root });
  return root;
}

function collectSpellDecorations(
  decorations: Decoration[],
  segment: string,
  basePos: number,
  trie: SpellTrieNode | null
): void {
  if (!trie || !segment) return;

  const len = segment.length;
  let i = 0;

  while (i < len) {
    const firstChar = normalizeSpellChar(segment[i]);
    let node = trie.children.get(firstChar);

    if (node && (i === 0 || !isWordChar(segment[i - 1]) || !isWordChar(segment[i]))) {
      let bestEnd = -1;
      let bestCanonical: string | undefined;
      let j = i;

      while (node) {
        const nextPos = j + 1;
        if (node.canonicalName !== undefined) {
          if (nextPos === len || !isWordChar(segment[nextPos]) || !isWordChar(segment[j])) {
            bestEnd = nextPos;
            bestCanonical = node.canonicalName;
          }
        }
        j = nextPos;
        if (j >= len) break;
        node = node.children.get(normalizeSpellChar(segment[j]));
      }

      if (bestCanonical !== undefined && bestEnd > i) {
        decorations.push(
          Decoration.inline(basePos + i, basePos + bestEnd, {
            class: 'lss-deco-spell',
            'data-spell-name': bestCanonical,
            title: `Открыть заклинание: ${bestCanonical}`
          })
        );
        i = bestEnd;
        continue;
      }
    }

    i += 1;
  }
}

export function buildLssDecorations(doc: PMNode, spellIndex: SpellIndex | null): DecorationSet {
  const decorations: Decoration[] = [];
  const trie = spellIndex && spellIndex.size > 0 ? getSpellTrie(spellIndex) : null;

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;

    // Skip explicit hyperlinks so we do not interfere with anchor clicks
    if (node.marks.some((mark) => mark.type.name === 'link')) {
      return;
    }

    const text = node.text;
    let lastIndex = 0;

    for (const match of text.matchAll(DICE_MATCH_RE)) {
      const matchStart = match.index ?? 0;
      const [fullMatch, hitSign, hitValue, diceExpr] = match;
      const matchEnd = matchStart + fullMatch.length;

      if (matchStart > lastIndex) {
        collectSpellDecorations(
          decorations,
          text.slice(lastIndex, matchStart),
          pos + lastIndex,
          trie
        );
      }

      if (hitSign !== undefined && hitValue !== undefined) {
        const sign = hitSign === '+' ? '+' : '-';
        const formula = `1d20${sign}${hitValue}`;
        decorations.push(
          Decoration.inline(pos + matchStart, pos + matchEnd, {
            class: 'lss-deco-dice',
            'data-dice-formula': formula,
            'data-dice-label': 'Попадание',
            title: `Бросить ${formula}`
          })
        );
      } else if (diceExpr !== undefined) {
        const formula = normalizeDiceExpression(diceExpr);
        decorations.push(
          Decoration.inline(pos + matchStart, pos + matchEnd, {
            class: 'lss-deco-dice',
            'data-dice-formula': formula,
            'data-dice-label': diceExpr,
            title: `Бросить ${formula}`
          })
        );
      }

      lastIndex = matchEnd;
    }

    if (lastIndex < text.length) {
      collectSpellDecorations(decorations, text.slice(lastIndex), pos + lastIndex, trie);
    }
  });

  return DecorationSet.create(doc, decorations);
}

export interface LssAutoDecorationsOptions {
  getSpellIndex: () => SpellIndex | null;
  getRollLabelPrefix: () => string | undefined;
  getOnRoll: () => ((formula: string, label?: string) => void) | undefined;
  getOnSpellClick: () => ((spellName: string) => void) | undefined;
}

export const LssAutoDecorations = Extension.create<LssAutoDecorationsOptions>({
  name: 'lssAutoDecorations',

  addOptions() {
    return {
      getSpellIndex: () => null,
      getRollLabelPrefix: () => undefined,
      getOnRoll: () => undefined,
      getOnSpellClick: () => undefined
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;

    return [
      new Plugin<DecorationSet>({
        key: LSS_DECORATIONS_KEY,
        state: {
          init(_, state) {
            return buildLssDecorations(state.doc, options.getSpellIndex());
          },
          apply(tr, oldSet, _oldState, newState) {
            if (tr.docChanged || tr.getMeta(LSS_DECORATIONS_KEY)) {
              return buildLssDecorations(newState.doc, options.getSpellIndex());
            }
            return oldSet.map(tr.mapping, tr.doc);
          }
        },
        props: {
          decorations(state) {
            return LSS_DECORATIONS_KEY.getState(state) ?? DecorationSet.empty;
          },
          handleDOMEvents: {
            click(_view, event) {
              const target = event.target as HTMLElement | null;
              if (!target) return false;

              // Ignore if user just drag-selected text
              if (typeof window !== 'undefined') {
                const sel = window.getSelection();
                if (sel && !sel.isCollapsed) return false;
              }

              const diceEl = target.closest<HTMLElement>('[data-dice-formula]');
              if (diceEl) {
                const formula = diceEl.getAttribute('data-dice-formula');
                const onRoll = options.getOnRoll();
                if (formula && onRoll) {
                  event.stopPropagation();
                  const prefix = options.getRollLabelPrefix();
                  const rawLabel = diceEl.getAttribute('data-dice-label') || formula;
                  const label = prefix ? `${prefix}: ${rawLabel}` : rawLabel;
                  onRoll(formula, label);
                  return true;
                }
              }

              const spellEl = target.closest<HTMLElement>('[data-spell-name]');
              if (spellEl) {
                const spellName = spellEl.getAttribute('data-spell-name');
                const onSpellClick = options.getOnSpellClick();
                if (spellName && onSpellClick) {
                  event.stopPropagation();
                  onSpellClick(spellName);
                  return true;
                }
              }

              return false;
            }
          }
        }
      })
    ];
  }
});
