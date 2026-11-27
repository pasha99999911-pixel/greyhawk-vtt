import type { SpellCardItem, SpellDto } from '@greyhawk/shared';

export interface NormalizedSpellCard {
  ref: string;
  level: number;
  name: string;
  en: string;
  school: string;
  concentration: boolean;
  ritual: boolean;
  castingTime: string;
  range: string;
  duration: string;
  components: string;
  desc: string;
  higherLevels: string;
  source: string;
}

export interface SpellCardBlock {
  type: 'p' | 'bullet' | 'higher';
  text: string;
}

export interface SpellCardPartEntry {
  sp: NormalizedSpellCard;
  blocks: SpellCardBlock[];
  partIdx: number;
  totalParts: number;
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineHtmlForMeasure(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,;:!?)]|$)/g, '$1<em>$2</em>');
}

export function compactSchoolName(schoolRaw: string): string {
  const s = String(schoolRaw || '').trim();
  if (!s) return 'Магия';
  const parenIdx = s.indexOf('(');
  return (parenIdx > 0 ? s.slice(0, parenIdx) : s).trim();
}

export function compactCastingTime(raw: string): string {
  const t = String(raw || '').trim();
  if (!t) return 'Действие';
  if (/^1\s+действие$/i.test(t)) return 'Действие';
  if (/^1\s+бонусное\s+действие$/i.test(t)) return 'Бон. действие';
  if (/^1\s+реакция/i.test(t)) {
    const m = t.match(/,\s*(.+)$/);
    return m ? `Реакция (${m[1].slice(0, 22)})` : 'Реакция';
  }
  return t;
}

export function compactDuration(raw: string, isConc: boolean): string {
  let d = String(raw || '').trim();
  if (!d) return 'Мгновенная';
  if (isConc) {
    d = d.replace(/^Концентрация,?\s*/i, '');
    d = d.replace(/^вплоть\s+/i, '');
  }
  return d || 'Мгновенная';
}

export function compactComponents(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const mIdx = s.indexOf('(');
  if (mIdx >= 0) {
    const head = s.slice(0, mIdx).replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    const tail = s.slice(mIdx).trim();
    return `${head} ${tail}`.trim();
  }
  return s.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
}

export function spellDtoToCardItem(sp: SpellDto): SpellCardItem {
  const data = sp.data ?? {};
  return {
    ref: sp.slug,
    dbKey: sp.slug,
    name: sp.name,
    en: sp.nameEn || '',
    level: sp.level,
    school: sp.school || '',
    castingTime: String(data.casting_time ?? ''),
    range: String(data.range ?? ''),
    components: String(data.components ?? ''),
    duration: String(data.duration ?? ''),
    classes: String(data.classes ?? ''),
    source: sp.sourceGroup || (sp.homebrew ? 'HB' : ''),
    homebrew: sp.homebrew,
    concentration: Boolean(data.concentration),
    ritual: Boolean(data.ritual),
    description: String(data.desc ?? data.description ?? ''),
    higherLevels: String(data.higher_levels ?? data.higherLevels ?? '')
  };
}

export function normalizeSpellCardData(raw: SpellCardItem | null | undefined): NormalizedSpellCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const ref = String(raw.ref || raw.dbKey || raw.name || '').trim();
  const level = Math.max(0, Math.min(10, Number(raw.level) || 0));
  const name = String(raw.name || 'Заклинание').trim();
  const en = String(raw.en || '').trim();
  const school = compactSchoolName(raw.school || '');
  const concentration = Boolean(raw.concentration);
  const ritual = Boolean(raw.ritual);
  const castingTime = compactCastingTime(raw.castingTime || '');
  const range = String(raw.range || '—').trim() || '—';
  const duration = compactDuration(raw.duration || '', concentration);
  const components = compactComponents(raw.components || '');
  const desc = String(raw.description || '').trim();
  const higherLevels = String(raw.higherLevels || '').trim();
  const source = String(raw.source || (raw.homebrew ? 'HB' : '')).trim();

  return {
    ref,
    level,
    name,
    en,
    school,
    concentration,
    ritual,
    castingTime,
    range,
    duration,
    components,
    desc,
    higherLevels,
    source
  };
}

export function buildParagraphBlocks(sp: NormalizedSpellCard): SpellCardBlock[] {
  const blocks: SpellCardBlock[] = [];
  const rawDesc = String(sp.desc || '').replace(/\r/g, '');
  const paras = rawDesc
    .split(/\n+/)
    .map((x) => x.trim())
    .filter(Boolean);

  for (const p of paras) {
    const isBullet = /^[-*\u2022]\s+/.test(p);
    const clean = isBullet ? p.replace(/^[-*\u2022]\s+/, '') : p;
    blocks.push({ type: isBullet ? 'bullet' : 'p', text: clean });
  }

  if (sp.higherLevels) {
    blocks.push({
      type: 'higher',
      text: sp.higherLevels.replace(/\s*\n+\s*/g, ' ').trim()
    });
  }

  if (blocks.length === 0) {
    blocks.push({ type: 'p', text: 'Описание отсутствует.' });
  }
  return blocks;
}

function renderBlocksHtmlForMeasure(blocks: SpellCardBlock[]): string {
  let html = '';
  let inList = false;
  for (const b of blocks) {
    if (b.type === 'bullet') {
      if (!inList) {
        html += '<ul class="lss-sc-bullets">';
        inList = true;
      }
      html += `<li>${formatInlineHtmlForMeasure(b.text)}</li>`;
    } else {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      if (b.type === 'higher') {
        html += `<p class="lss-sc-higher"><strong>На высоких кругах.</strong> ${formatInlineHtmlForMeasure(b.text)}</p>`;
      } else {
        html += `<p>${formatInlineHtmlForMeasure(b.text)}</p>`;
      }
    }
  }
  if (inList) html += '</ul>';
  return html;
}

let measurerEl: HTMLDivElement | null = null;

function ensureMeasurer(): HTMLDivElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (measurerEl && document.body.contains(measurerEl)) return measurerEl;
  measurerEl = document.createElement('div');
  measurerEl.id = 'lss-sc-measurer';
  measurerEl.className = 'lss-sc-measurer no-print';
  measurerEl.setAttribute('aria-hidden', 'true');
  document.body.appendChild(measurerEl);
  return measurerEl;
}

function fitsInMeasurer(
  sp: NormalizedSpellCard,
  blocks: SpellCardBlock[],
  partIdx: number,
  totalParts: number
): boolean | null {
  const host = ensureMeasurer();
  if (!host) return null;

  const footerLeft = sp.en ? `${sp.school} | ${sp.en}` : sp.school;
  host.innerHTML = `
    <article class="lss-spellcard">
      <div class="lss-sc-container">
        <div class="lss-sc-header">
          <span class="lss-sc-level">${sp.level === 0 ? 'З' : sp.level}</span>
          <h4 class="lss-sc-title">${escapeHtml(sp.name)}</h4>
          ${totalParts > 1 ? `<span class="lss-sc-part">${partIdx}/${totalParts}</span>` : ''}
        </div>
        <div class="lss-sc-info">
          ${sp.concentration ? '<span class="lss-sc-badge is-conc">К</span>' : ''}
          ${sp.ritual ? '<span class="lss-sc-badge is-rit">Р</span>' : ''}
          <span class="lss-sc-tag"><span>${escapeHtml(sp.castingTime)}</span></span>
          <span class="lss-sc-tag"><span>${escapeHtml(sp.range)}</span></span>
          <span class="lss-sc-tag"><span>${escapeHtml(sp.duration)}</span></span>
        </div>
        <div class="lss-sc-text">${renderBlocksHtmlForMeasure(blocks)}</div>
        <div class="lss-sc-footer">
          ${sp.components ? `<div class="lss-sc-comp"><span>${escapeHtml(sp.components)}</span></div>` : ''}
          <div class="lss-sc-footer-bottom">
            <span class="lss-sc-school-en">${escapeHtml(footerLeft)}</span>
            ${sp.source ? `<span class="lss-sc-src">${escapeHtml(sp.source)}</span>` : ''}
          </div>
        </div>
      </div>
    </article>
  `;

  const textBox = host.querySelector<HTMLElement>('.lss-sc-text');
  if (!textBox || textBox.clientHeight < 40) return null;
  return textBox.scrollHeight <= textBox.clientHeight + 1;
}

export function splitByCharBudget(
  blocks: SpellCardBlock[],
  maxChars = 640
): SpellCardBlock[][] {
  const chunks: SpellCardBlock[][] = [];
  let cur: SpellCardBlock[] = [];
  let curLen = 0;

  for (const b of blocks) {
    const len = b.text.length + (b.type === 'higher' ? 22 : 8);
    if (cur.length > 0 && curLen + len > maxChars) {
      chunks.push(cur);
      cur = [b];
      curLen = len;
    } else if (len > maxChars) {
      const words = b.text.split(/\s+/);
      let acc: string[] = [];
      let accLen = 0;
      for (const w of words) {
        if (acc.length > 0 && curLen + accLen + w.length + 1 > maxChars) {
          cur.push({ type: b.type, text: acc.join(' ') });
          chunks.push(cur);
          cur = [];
          curLen = 0;
          acc = [w];
          accLen = w.length;
        } else {
          acc.push(w);
          accLen += w.length + 1;
        }
      }
      if (acc.length > 0) {
        cur.push({ type: b.type === 'higher' ? 'p' : b.type, text: acc.join(' ') });
        curLen += accLen;
      }
    } else {
      cur.push(b);
      curLen += len;
    }
  }

  if (cur.length > 0) chunks.push(cur);
  return chunks.length > 0 ? chunks : [blocks];
}

export function splitSpellIntoCardParts(
  rawSpell: SpellCardItem
): Array<{ sp: NormalizedSpellCard; blocks: SpellCardBlock[] }> {
  const sp = normalizeSpellCardData(rawSpell);
  if (!sp) return [];
  const blocks = buildParagraphBlocks(sp);

  const probe = fitsInMeasurer(sp, blocks, 1, 1);
  if (probe === true) {
    return [{ sp, blocks }];
  }
  if (probe === null) {
    return splitByCharBudget(blocks).map((chunk) => ({ sp, blocks: chunk }));
  }

  const parts: Array<{ sp: NormalizedSpellCard; blocks: SpellCardBlock[] }> = [];
  const queue = blocks.map((b) => ({ ...b }));
  let safety = 0;

  while (queue.length > 0 && safety < 40) {
    safety += 1;
    const accepted: SpellCardBlock[] = [];
    while (queue.length > 0) {
      const nextBlock = queue[0];
      const candidate = [...accepted, nextBlock];
      if (fitsInMeasurer(sp, candidate, parts.length + 1, 2)) {
        accepted.push(queue.shift()!);
      } else {
        const words = nextBlock.text.split(/\s+/).filter(Boolean);
        if (words.length > 1) {
          let lo = 1;
          let hi = words.length - 1;
          let best = 0;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const headBlock: SpellCardBlock = {
              type: nextBlock.type,
              text: words.slice(0, mid).join(' ')
            };
            if (fitsInMeasurer(sp, [...accepted, headBlock], parts.length + 1, 2)) {
              best = mid;
              lo = mid + 1;
            } else {
              hi = mid - 1;
            }
          }
          if (best > 0) {
            accepted.push({ type: nextBlock.type, text: words.slice(0, best).join(' ') });
            queue[0] = {
              type: nextBlock.type === 'higher' ? 'p' : nextBlock.type,
              text: words.slice(best).join(' ')
            };
          }
        }
        if (accepted.length === 0) {
          accepted.push(queue.shift()!);
        }
        break;
      }
    }
    parts.push({ sp, blocks: accepted });
  }

  return parts;
}

export function buildCardEntries(spellsList: SpellCardItem[]): SpellCardPartEntry[] {
  const entries: SpellCardPartEntry[] = [];
  for (const raw of spellsList) {
    const parts = splitSpellIntoCardParts(raw);
    const total = parts.length;
    parts.forEach((p, idx) => {
      entries.push({
        sp: p.sp,
        blocks: p.blocks,
        partIdx: idx + 1,
        totalParts: total
      });
    });
  }
  return entries;
}
