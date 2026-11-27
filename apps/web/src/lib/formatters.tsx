import { useMemo, type MouseEvent, type ReactElement, type ReactNode } from 'react';

export type SpellIndex = ReadonlyMap<string, string> | ReadonlySet<string>;

export interface FormatTextOptions {
  labelPrefix?: string;
  spellIndex?: SpellIndex;
  onRoll?: (formula: string, label?: string) => void;
  onSpellClick?: (spellName: string) => void;
  diceButtonClassName?: string;
  spellButtonClassName?: string;
}

export interface FormattedDiceTextProps extends FormatTextOptions {
  text: string;
  className?: string;
}

interface SpellTrieNode {
  children: Map<string, SpellTrieNode>;
  canonicalName?: string;
}

interface CachedSpellTrie {
  size: number;
  root: SpellTrieNode;
}

const DEFAULT_DICE_BUTTON_CLASS = 'dice-roll-btn';
const DEFAULT_SPELL_BUTTON_CLASS = 'spell-link-btn';

const DICE_TOKEN_REGEX =
  /(?<![\p{L}\p{N}_])(?:([+\-−–])\s*(\d+)\s*к\s+попаданию(?![\p{L}\p{N}_])|(\d+\s*\(\s*)(\d+[dDкК]\d+(?:\s*[+\-−–]\s*\d+)?)(\s*\))|(\d+[dDкК]\d+(?:\s*[+\-−–]\s*\d+)?)(?![\p{L}\p{N}_]))/giu;

const WORD_CHAR_REGEX = /[\p{L}\p{N}_]/u;

const spellTrieCache = new WeakMap<object, CachedSpellTrie>();

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && WORD_CHAR_REGEX.test(ch);
}

function normalizeSpellChar(ch: string): string {
  if (ch === '\u00A0' || ch === '\u202F') {
    return ' ';
  }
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
      if (!normalizedKey) continue;
      insertSpellIntoTrie(root, normalizedKey, canonical);
    }
  } else {
    for (const rawName of spellIndex.values()) {
      const normalizedKey = rawName.trim().replace(/[\u00A0\u202F]/g, ' ').toLowerCase();
      if (!normalizedKey) continue;
      insertSpellIntoTrie(root, normalizedKey, rawName);
    }
  }

  spellTrieCache.set(spellIndex, { size: spellIndex.size, root });
  return root;
}

export function normalizeDiceFormula(raw: string): string {
  return raw
    .trim()
    .replace(/[−–]/g, '-')
    .replace(/[кКD]/g, 'd')
    .replace(/\s*([+-])\s*/g, '$1')
    .replace(/\s+/g, '');
}

function createDiceButton(
  key: string,
  displayText: string,
  formula: string,
  label: string | undefined,
  className: string,
  onRoll?: (formula: string, label?: string) => void
): ReactElement {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onRoll?.(formula, label);
  };

  return (
    <button
      key={key}
      type="button"
      className={className}
      disabled={!onRoll}
      onClick={handleClick}
      title={`Бросить ${formula}`}
      aria-label={label ? `${label}: бросить ${formula}` : `Бросить ${formula}`}
    >
      {displayText}
    </button>
  );
}

function createSpellButton(
  key: string,
  displayText: string,
  canonicalName: string,
  className: string,
  onSpellClick?: (spellName: string) => void
): ReactElement {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onSpellClick?.(canonicalName);
  };

  return (
    <button
      key={key}
      type="button"
      className={className}
      disabled={!onSpellClick}
      onClick={handleClick}
      title={`Открыть заклинание: ${canonicalName}`}
    >
      {displayText}
    </button>
  );
}

function appendPlainWithSpells(
  target: ReactNode[],
  segment: string,
  trie: SpellTrieNode | null,
  spellButtonClassName: string,
  onSpellClick: ((spellName: string) => void) | undefined,
  nextKey: () => string
): void {
  if (!segment) return;

  if (!trie) {
    target.push(segment);
    return;
  }

  const len = segment.length;
  let plainStart = 0;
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
        if (i > plainStart) {
          target.push(segment.slice(plainStart, i));
        }

        const matchedText = segment.slice(i, bestEnd);
        target.push(
          createSpellButton(
            nextKey(),
            matchedText,
            bestCanonical,
            spellButtonClassName,
            onSpellClick
          )
        );

        i = bestEnd;
        plainStart = bestEnd;
        continue;
      }
    }

    i += 1;
  }

  if (plainStart < len) {
    target.push(segment.slice(plainStart));
  }
}

export function renderFormattedText(
  text: string,
  options: FormatTextOptions = {}
): ReactNode[] {
  if (!text) return [];

  const {
    labelPrefix,
    spellIndex,
    onRoll,
    onSpellClick,
    diceButtonClassName = DEFAULT_DICE_BUTTON_CLASS,
    spellButtonClassName = DEFAULT_SPELL_BUTTON_CLASS
  } = options;

  const spellTrie = spellIndex && spellIndex.size > 0 ? getSpellTrie(spellIndex) : null;
  const nodes: ReactNode[] = [];

  let keyCounter = 0;
  const nextKey = (prefix: string) => `${prefix}-${keyCounter++}`;
  const nextSpellKey = () => nextKey('spell');

  let lastIndex = 0;

  for (const match of text.matchAll(DICE_TOKEN_REGEX)) {
    const matchIndex = match.index ?? 0;
    const [
      fullMatch,
      hitSign,
      hitValue,
      avgPrefix,
      avgFormula,
      avgSuffix,
      standaloneFormula
    ] = match;

    if (matchIndex > lastIndex) {
      appendPlainWithSpells(
        nodes,
        text.slice(lastIndex, matchIndex),
        spellTrie,
        spellButtonClassName,
        onSpellClick,
        nextSpellKey
      );
    }

    if (hitSign !== undefined && hitValue !== undefined) {
      const normalizedSign = hitSign === '+' ? '+' : '-';
      const formula = `1d20${normalizedSign}${hitValue}`;
      const hitLabel = labelPrefix ? `${labelPrefix}: попадание` : 'Попадание';

      nodes.push(
        createDiceButton(
          nextKey('hit'),
          fullMatch,
          formula,
          hitLabel,
          diceButtonClassName,
          onRoll
        )
      );
    } else if (avgPrefix !== undefined && avgFormula !== undefined && avgSuffix !== undefined) {
      const normalizedFormula = normalizeDiceFormula(avgFormula);

      nodes.push(avgPrefix);
      nodes.push(
        createDiceButton(
          nextKey('avg'),
          avgFormula,
          normalizedFormula,
          labelPrefix,
          diceButtonClassName,
          onRoll
        )
      );
      nodes.push(avgSuffix);
    } else if (standaloneFormula !== undefined) {
      const normalizedFormula = normalizeDiceFormula(standaloneFormula);

      nodes.push(
        createDiceButton(
          nextKey('dice'),
          standaloneFormula,
          normalizedFormula,
          labelPrefix,
          diceButtonClassName,
          onRoll
        )
      );
    }

    lastIndex = matchIndex + fullMatch.length;
  }

  if (lastIndex < text.length) {
    appendPlainWithSpells(
      nodes,
      text.slice(lastIndex),
      spellTrie,
      spellButtonClassName,
      onSpellClick,
      nextSpellKey
    );
  }

  return nodes;
}

export function FormattedDiceText({
  text,
  labelPrefix,
  spellIndex,
  onRoll,
  onSpellClick,
  className,
  diceButtonClassName,
  spellButtonClassName
}: FormattedDiceTextProps): ReactElement | null {
  const nodes = useMemo(
    () =>
      renderFormattedText(text, {
        labelPrefix,
        spellIndex,
        onRoll,
        onSpellClick,
        diceButtonClassName,
        spellButtonClassName
      }),
    [
      text,
      labelPrefix,
      spellIndex,
      onRoll,
      onSpellClick,
      diceButtonClassName,
      spellButtonClassName
    ]
  );

  if (nodes.length === 0) {
    return null;
  }

  if (className) {
    return <span className={className}>{nodes}</span>;
  }

  return <>{nodes}</>;
}
