export interface DiceTerm {
  sign: 1 | -1;
  count: number;
  sides: number;
  keepMode?: 'kh' | 'kl';
  keepCount?: number;
}

export interface ParsedDiceFormula {
  raw: string;
  normalized: string;
  dice: DiceTerm[];
  modifier: number;
}

export interface DiceRollTermResult {
  term: string;
  sign: 1 | -1;
  sides: number;
  rolls: number[];
  kept: number[];
  subtotal: number;
}

export interface DiceRollResult {
  formula: string;
  normalized: string;
  total: number;
  rolls: number[];
  modifier: number;
  terms: DiceRollTermResult[];
  isCritical: boolean;
  isFumble: boolean;
}

export interface DiceTextSegment {
  type: 'text' | 'dice';
  value: string;
  normalized?: string;
}

const MAX_DICE_COUNT = 200;
const MAX_DICE_SIDES = 1000;

export function normalizeDiceExpression(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[кКдДdD]/g, 'd')
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, '');
}

export function parseDiceFormula(raw: string): ParsedDiceFormula | null {
  const normalized = normalizeDiceExpression(raw);
  if (!normalized) return null;

  const tokenRe = /([+-]?)(?:(\d*)d(\d+)(?:(kh|kl)(\d+))?|(\d+))/gi;
  const dice: DiceTerm[] = [];
  let modifier = 0;
  let consumed = 0;

  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(normalized)) !== null) {
    if (m.index !== consumed) return null;
    consumed = tokenRe.lastIndex;

    const signChar = m[1];
    if (m.index > 0 && !signChar) return null;
    const sign: 1 | -1 = signChar === '-' ? -1 : 1;

    if (m[3] !== undefined) {
      const count = m[2] === '' ? 1 : Number(m[2]);
      const sides = Number(m[3]);
      if (!Number.isInteger(count) || count < 1 || count > MAX_DICE_COUNT) return null;
      if (!Number.isInteger(sides) || sides < 2 || sides > MAX_DICE_SIDES) return null;

      const keepMode = m[4] ? (m[4].toLowerCase() as 'kh' | 'kl') : undefined;
      const keepCount = m[5] ? Number(m[5]) : undefined;
      if (keepCount !== undefined && (!Number.isInteger(keepCount) || keepCount < 1 || keepCount > count)) {
        return null;
      }

      dice.push({ sign, count, sides, keepMode, keepCount });
    } else if (m[6] !== undefined) {
      const val = Number(m[6]);
      if (!Number.isFinite(val)) return null;
      modifier += sign * val;
    }
  }

  if (consumed !== normalized.length) return null;
  if (dice.length === 0 && modifier === 0 && normalized !== '0') return null;

  return {
    raw: String(raw || '').trim(),
    normalized,
    dice,
    modifier
  };
}

export function rollDiceExpression(
  raw: string,
  rng: () => number = Math.random
): DiceRollResult {
  const parsed = parseDiceFormula(raw);
  if (!parsed) {
    throw new Error(`Некорректная формула броска: ${raw}`);
  }

  const terms: DiceRollTermResult[] = [];
  const allRolls: number[] = [];
  let total = parsed.modifier;

  for (const d of parsed.dice) {
    const rolls: number[] = [];
    for (let i = 0; i < d.count; i++) {
      const r = Math.floor(rng() * d.sides) + 1;
      const clamped = Math.max(1, Math.min(d.sides, r));
      rolls.push(clamped);
    }

    let kept = rolls;
    if (d.keepMode && d.keepCount) {
      const sorted = [...rolls].sort((a, b) => (d.keepMode === 'kh' ? b - a : a - b));
      kept = sorted.slice(0, d.keepCount);
    }

    const sum = kept.reduce((acc, n) => acc + n, 0);
    const subtotal = d.sign * sum;
    total += subtotal;
    allRolls.push(...rolls);

    const keepPart = d.keepMode && d.keepCount ? `${d.keepMode}${d.keepCount}` : '';
    terms.push({
      term: `${d.sign < 0 ? '-' : ''}${d.count}d${d.sides}${keepPart}`,
      sign: d.sign,
      sides: d.sides,
      rolls,
      kept,
      subtotal
    });
  }

  const isSingleD20 =
    parsed.dice.length === 1 &&
    parsed.dice[0].sides === 20 &&
    (parsed.dice[0].count === 1 || parsed.dice[0].keepCount === 1);

  const primaryKept = isSingleD20 ? terms[0]?.kept[0] : undefined;

  return {
    formula: parsed.raw,
    normalized: parsed.normalized,
    total,
    rolls: allRolls,
    modifier: parsed.modifier,
    terms,
    isCritical: isSingleD20 && primaryKept === 20,
    isFumble: isSingleD20 && primaryKept === 1
  };
}

const INLINE_DICE_RE = /(?<![A-Za-zА-Яа-яЁё0-9])(\d{1,3}[кКдДdD]\d{1,3}(?:(?:kh|kl)\d{1,2})?(?:\s*[+-]\s*(?:\d{1,3}[кКдДdD]\d{1,3}|\d{1,4}))*)(?![A-Za-zА-Яа-яЁё0-9])/g;

export function parseDiceSegments(text: string): DiceTextSegment[] {
  const src = String(text || '');
  if (!src) return [];

  const segments: DiceTextSegment[] = [];
  let lastIndex = 0;

  INLINE_DICE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_DICE_RE.exec(src)) !== null) {
    if (m.index > lastIndex) {
      segments.push({ type: 'text', value: src.slice(lastIndex, m.index) });
    }
    const rawMatch = m[1];
    const parsed = parseDiceFormula(rawMatch);
    if (parsed && parsed.dice.length > 0) {
      segments.push({ type: 'dice', value: rawMatch, normalized: parsed.normalized });
    } else {
      segments.push({ type: 'text', value: rawMatch });
    }
    lastIndex = m.index + rawMatch.length;
  }

  if (lastIndex < src.length) {
    segments.push({ type: 'text', value: src.slice(lastIndex) });
  }

  return segments;
}
