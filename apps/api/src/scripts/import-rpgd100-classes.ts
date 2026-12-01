import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import vm from 'node:vm';
import { eq } from 'drizzle-orm';
import type {
  ClassCompendiumData,
  ClassContentBlock,
  ClassFeatureDto,
  ClassProgressionColumn,
  ClassProgressionFeatureRef,
  ClassProgressionRow,
  ClassSubclassDto,
  ClassSubclassSourceKind
} from '@greyhawk/shared';
import { db } from '../db/index.js';
import { compendiumEntries } from '../db/schema.js';

interface RawRpgdSkill {
  level?: string | number;
  name?: string;
  description?: string;
}

interface RawRpgdSubclass {
  name?: string;
  source_book?: string;
  source?: string;
  description?: string;
  skills?: RawRpgdSkill[];
}

interface RawRpgdClass {
  id: string;
  name: string;
  hit_dice?: number;
  subclass_title?: string;
  source_book?: string;
  source?: string;
  description?: string;
  characteristics?: string;
  general_table?: string;
  level_skills?: RawRpgdSkill[];
  subclasses?: RawRpgdSubclass[];
}

const RPGD100_CLASSES_URL = 'https://rpgd100.ru/scripts/classes.js?v=1795793836';

const PRIMARY_ABILITY_MAP: Record<string, string> = {
  rogue: 'Ловкость',
  fighter: 'Сила или Ловкость',
  barbarian: 'Сила',
  bard: 'Харизма',
  cleric: 'Мудрость',
  druid: 'Мудрость',
  monk: 'Ловкость и Мудрость',
  paladin: 'Сила и Харизма',
  ranger: 'Ловкость и Мудрость',
  sorcerer: 'Харизма',
  warlock: 'Харизма',
  wizard: 'Интеллект',
  artificer: 'Интеллект',
  magus: 'Сила или Ловкость и Интеллект',
  'alternate-fighter': 'Сила или Ловкость',
  'alternate-rogue': 'Ловкость',
  'alternate-barbarian': 'Сила',
  'alternate-bard': 'Харизма',
  'alternate-cleric': 'Мудрость',
  'alternate-druid': 'Мудрость',
  'alternate-monk': 'Ловкость и Мудрость',
  'alternate-paladin': 'Сила и Харизма',
  'alternate-ranger': 'Ловкость и Мудрость',
  'alternate-sorcerer': 'Харизма',
  'alternate-warlock': 'Харизма',
  'alternate-wizard': 'Интеллект',
  'alternate-artificer': 'Интеллект',
  'alternate-blood-hunter': 'Сила или Ловкость и Интеллект',
  savant: 'Интеллект',
  shaman: 'Мудрость',
  psion: 'Интеллект',
  vessel: 'Телосложение или Харизма',
  shifter: 'Сила или Ловкость и Мудрость',
  warlord: 'Сила или Харизма и Интеллект',
  commoner: 'Любая характеристика',
  brawler: 'Сила и Телосложение',
  wanderer: 'Ловкость и Интеллект'
};

function decodeEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&laquo;/gi, '«')
    .replace(/&raquo;/gi, '»')
    .replace(/&hellip;/gi, '…')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function cleanText(raw: string): string {
  return decodeEntities(raw)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const HTML_TAG_RE = /<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s[^>]*)?>/g;
const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;

function stripTags(html: string): string {
  return cleanText(
    html
      .replace(HTML_COMMENT_RE, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(HTML_TAG_RE, ' ')
  );
}

function inlineHtmlToMarkdown(html: string): string {
  const withInline = html
    .replace(HTML_COMMENT_RE, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_, inner) => {
      const t = stripTags(inner);
      return t ? `**${t}**` : '';
    })
    .replace(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_, inner) => {
      const t = stripTags(inner);
      return t ? `*${t}*` : '';
    })
    .replace(HTML_TAG_RE, '');
  return cleanText(withInline);
}

function makeAnchorId(prefix: string, name: string, index: number): string {
  const base = name
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-z0-9\u0400-\u04FF]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return `${prefix}-${base || 'item'}-${index}`;
}

function splitRussianAndEnglishName(raw: string): { name: string; nameEn: string } {
  const trimmed = cleanText(raw);
  const match = trimmed.match(/^(.+?)\s*\(([A-Za-z0-9\s,'’&\-:/]+)\)\s*$/);
  if (match) {
    return {
      name: match[1].trim(),
      nameEn: match[2].trim()
    };
  }
  return { name: trimmed, nameEn: '' };
}

function findMatchingCloseTag(html: string, tagName: string, openEndIndex: number): number {
  const re = new RegExp(`<(\\/)?${tagName}\\b[^>]*>`, 'gi');
  re.lastIndex = openEndIndex;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    if (m[1]) {
      depth -= 1;
      if (depth === 0) {
        return m.index;
      }
    } else if (!m[0].endsWith('/>')) {
      depth += 1;
    }
  }
  return -1;
}

function parseTableHtml(tableHtml: string): ClassContentBlock | null {
  const capMatch = tableHtml.match(/<caption\b[^>]*>([\s\S]*?)<\/caption>/i);
  const caption = capMatch ? stripTags(capMatch[1]) : undefined;

  const headers: string[] = [];
  const theadMatch = tableHtml.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i);
  if (theadMatch) {
    for (const th of theadMatch[1].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)) {
      headers.push(stripTags(th[1]));
    }
  }

  const rows: string[][] = [];
  const tbodyMatch = tableHtml.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i);
  const bodySource = tbodyMatch ? tbodyMatch[1] : tableHtml.replace(/<thead\b[^>]*>[\s\S]*?<\/thead>/gi, '');

  for (const tr of bodySource.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells: string[] = [];
    for (const cell of tr[1].matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)) {
      cells.push(inlineHtmlToMarkdown(cell[1]));
    }
    if (cells.length > 0) {
      if (headers.length === 0 && tr[1].includes('<th')) {
        headers.push(...cells.map((c) => c.replace(/\*\*/g, '')));
      } else {
        rows.push(cells);
      }
    }
  }

  if (headers.length === 0 && rows.length === 0) return null;
  return { type: 'table', ...(caption ? { caption } : {}), headers, rows };
}

function parseHtmlToBlocks(html: string): ClassContentBlock[] {
  if (!html || !html.trim()) return [];
  const blocks: ClassContentBlock[] = [];
  const blockTagRe = /<(details|table|ul|ol|blockquote|aside|h3|h4|h5|p|div)\b[^>]*>/gi;

  let pos = 0;
  while (pos < html.length) {
    blockTagRe.lastIndex = pos;
    const match = blockTagRe.exec(html);
    if (!match) {
      const rest = inlineHtmlToMarkdown(html.slice(pos));
      if (rest) blocks.push({ type: 'paragraph', text: rest });
      break;
    }

    const before = inlineHtmlToMarkdown(html.slice(pos, match.index));
    if (before) {
      blocks.push({ type: 'paragraph', text: before });
    }

    const tag = match[1].toLowerCase();
    const openEnd = match.index + match[0].length;
    const closeIdx = findMatchingCloseTag(html, tag, openEnd);
    const closeTagLen = `</${tag}>`.length;
    const inner = closeIdx === -1 ? html.slice(openEnd) : html.slice(openEnd, closeIdx);
    pos = closeIdx === -1 ? html.length : closeIdx + closeTagLen;

    if (tag === 'div') {
      blocks.push(...parseHtmlToBlocks(inner));
      continue;
    }

    if (tag === 'details') {
      const sumMatch = inner.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
      const summary = sumMatch ? stripTags(sumMatch[1]) : 'Подробности';
      const restHtml = sumMatch ? inner.replace(sumMatch[0], '') : inner;
      const innerBlocks = parseHtmlToBlocks(restHtml);
      if (innerBlocks.length > 0) {
        blocks.push({ type: 'details', summary, blocks: innerBlocks });
      }
      continue;
    }

    if (tag === 'table') {
      const tbl = parseTableHtml(inner);
      if (tbl) blocks.push(tbl);
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items: string[] = [];
      for (const li of inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
        const text = inlineHtmlToMarkdown(li[1]);
        if (text) items.push(text);
      }
      if (items.length > 0) {
        blocks.push({ type: 'list', ordered: tag === 'ol', items });
      }
      continue;
    }

    if (tag === 'blockquote' || tag === 'aside') {
      const text = inlineHtmlToMarkdown(inner);
      if (text) blocks.push({ type: 'quote', text });
      continue;
    }

    if (tag === 'h3' || tag === 'h4' || tag === 'h5') {
      const text = stripTags(inner);
      if (text) {
        blocks.push({
          type: 'heading',
          level: tag === 'h3' ? 3 : tag === 'h4' ? 4 : 5,
          text
        });
      }
      continue;
    }

    if (tag === 'p') {
      const text = inlineHtmlToMarkdown(inner);
      if (text) blocks.push({ type: 'paragraph', text });
    }
  }

  return blocks;
}

function parseCharacteristics(html: string, hitDieFallback?: number) {
  const result = {
    hitDie: hitDieFallback ? `1к${hitDieFallback}` : '1к8',
    hitDieValue: hitDieFallback ?? 8,
    hpAt1stLevel: '',
    hpAtHigherLevels: '',
    armor: '',
    weapons: '',
    tools: '',
    saves: [] as string[],
    skills: '',
    startingEquipment: [] as string[],
    startingGold: '',
    quickBuild: ''
  };

  if (!html) return result;

  // Parse all <li> elements for key-value proficiencies and HP
  for (const li of html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const plain = stripTags(li[1]);
    const kv = plain.match(/^([^:]+):\s*(.+)$/);
    if (!kv) continue;
    const key = kv[1].trim().toLowerCase();
    const val = kv[2].trim();

    if (key.includes('кость хитов')) {
      const dieMatch = val.match(/1[кd]\d+/i);
      if (dieMatch) result.hitDie = dieMatch[0].toLowerCase().replace('d', 'к');
    } else if (key.includes('хиты на 1')) {
      result.hpAt1stLevel = val;
    } else if (key.includes('хиты на следующих')) {
      result.hpAtHigherLevels = val;
    } else if (key === 'доспехи') {
      result.armor = val;
    } else if (key === 'оружие') {
      result.weapons = val;
    } else if (key === 'инструменты') {
      result.tools = val;
    } else if (key === 'спасброски') {
      result.saves = val
        .split(/[,;]/)
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (key === 'навыки') {
      result.skills = val;
    }
  }

  // Extract Equipment list
  const eqSection = html.match(/<h4\b[^>]*>\s*Снаряжение\s*<\/h4>([\s\S]*?)(?=<h4\b|<\/div>|$)/i);
  if (eqSection) {
    for (const li of eqSection[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
      const item = stripTags(li[1]);
      if (item) result.startingEquipment.push(item);
    }
    for (const p of eqSection[1].matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
      const text = stripTags(p[1]);
      if (text.includes('зм') || text.includes('откажетесь')) {
        result.startingGold = text;
      }
    }
  }

  // Extract Quick Build
  const qbSection = html.match(/<h4\b[^>]*>\s*Быстрое создание\s*<\/h4>([\s\S]*?)(?=<h4\b|<\/div>|$)/i);
  if (qbSection) {
    const text = stripTags(qbSection[1]);
    if (text) result.quickBuild = text;
  }

  return result;
}

function normFeatureName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9\u0400-\u04FF]+/g, ' ')
    .trim();
}

function splitFeatureCellNames(raw: string): string[] {
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  for (const ch of raw) {
    if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;
    if (ch === ',' && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function parseProgressionTable(
  tableHtml: string,
  baseFeatures: ClassFeatureDto[],
  subclassTitle: string
): { columns: ClassProgressionColumn[]; rows: ClassProgressionRow[]; subclassLevels: number[] } {
  const columns: ClassProgressionColumn[] = [];
  const rows: ClassProgressionRow[] = [];
  const subclassLevels: number[] = [];

  if (!tableHtml) return { columns, rows, subclassLevels };

  const theadMatch = tableHtml.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i);
  const rawHeaders: string[] = [];
  if (theadMatch) {
    for (const th of theadMatch[1].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)) {
      rawHeaders.push(stripTags(th[1]));
    }
  }

  rawHeaders.forEach((label, idx) => {
    const low = label.toLowerCase();
    if (low === 'ур.' || low === 'ур' || low === 'уровень') {
      columns.push({ key: 'level', label: 'Ур.', kind: 'level' });
    } else if (low === 'бм' || low.includes('бонус мастерства')) {
      columns.push({ key: 'proficiency', label: 'БМ', kind: 'proficiency' });
    } else if (low.includes('умения')) {
      columns.push({ key: 'features', label: 'Умения', kind: 'features' });
    } else if (/^[1-9]$/.test(label.trim())) {
      columns.push({ key: `slot_${label.trim()}`, label: `${label.trim()} кр.`, kind: 'spell_slot' });
    } else {
      columns.push({ key: `res_${idx}`, label, kind: 'resource' });
    }
  });

  const subTitleNorm = normFeatureName(subclassTitle);
  const tbodyMatch = tableHtml.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i);
  const bodyHtml = tbodyMatch ? tbodyMatch[1] : '';

  for (const tr of bodyHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rawCells = [...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (rawCells.length === 0) continue;

    const cells: Record<string, string> = {};
    let level = rows.length + 1;
    const featureRefs: ClassProgressionFeatureRef[] = [];

    columns.forEach((col, ci) => {
      const rawCell = rawCells[ci] ?? '';
      const plain = stripTags(rawCell) || '—';
      cells[col.key] = plain;

      if (col.kind === 'level') {
        const parsedLvl = parseInt(plain, 10);
        if (!Number.isNaN(parsedLvl)) level = parsedLvl;
      }

      if (col.kind === 'features' && plain !== '—' && plain !== '-' && plain !== '–') {
        const hasSubSpan =
          /class=["'][^"']*sub-feature-/i.test(rawCell) ||
          /color:\s*#47a3ff/i.test(rawCell);
        const names = splitFeatureCellNames(plain);

        for (const fName of names) {
          const fNorm = normFeatureName(fName);
          const isSubclassRef =
            (subTitleNorm && (fNorm === subTitleNorm || fNorm.includes(subTitleNorm))) ||
            /умение\s+(?:ремесла|архетипа|домена|традиции|коллегии|круга|клятвы|пути|ордена|покровителя|происхождения|дисциплины|специализации|конклава|духовности|пробуждения|родословной|академии|запечатанного|специальности|магической|божественного|эзотерического|священной|монастырской)/i.test(
              fName
            ) ||
            (hasSubSpan &&
              /архетип|орден|путь|традиция|коллегия|домен|клятва|круг|покровитель|происхождение|удел|подкласс|профильная школа|ремесло|духовность|пробуждение|родословная|академия|запечатанный дух|специальность/i.test(
                fName
              ));

          if (isSubclassRef) {
            if (!subclassLevels.includes(level)) subclassLevels.push(level);
            featureRefs.push({ name: fName, anchorId: 'subclasses', isSubclass: true });
            continue;
          }

          const fNormSimplified = fNorm
            .replace(/^(?:улучшение|улучшения|улучшенное|улучшенная)\s+/, '')
            .replace(/^вдохновение$/, 'бардовское вдохновение')
            .replace(/^варианты боевых стилей$/, 'боевой стиль');

          // Match against base features: exact level + name first, then name anywhere, then improved prefix fallback
          const matched =
            baseFeatures.find((bf) => bf.level === level && normFeatureName(bf.name) === fNorm) ??
            baseFeatures.find((bf) => normFeatureName(bf.name) === fNorm) ??
            baseFeatures.find(
              (bf) =>
                bf.level === level &&
                (normFeatureName(bf.name).includes(fNorm) || fNorm.includes(normFeatureName(bf.name)))
            ) ??
            baseFeatures.find((bf) => normFeatureName(bf.name) === fNormSimplified) ??
            baseFeatures.find(
              (bf) =>
                normFeatureName(bf.name).includes(fNormSimplified) ||
                fNormSimplified.includes(normFeatureName(bf.name))
            );

          featureRefs.push({
            name: fName,
            anchorId: matched?.id ?? ''
          });
        }
      }
    });

    rows.push({ level, cells, featureRefs });
  }

  return { columns, rows, subclassLevels };
}

function classifySubclassSource(sub: RawRpgdSubclass, parentIsLaserllama: boolean): ClassSubclassSourceKind {
  if (sub.source === 'official') return 'official';
  const bookLow = String(sub.source_book || '').toLowerCase();
  if (bookLow.includes('laserllama') || parentIsLaserllama) return 'laserllama';
  return 'unofficial';
}

function convertRawClass(raw: RawRpgdClass): {
  slug: string;
  name: string;
  nameEn: string;
  groupName: string;
  subtitle: string;
  sourceGroup: string;
  homebrew: boolean;
  data: ClassCompendiumData;
} {
  const sourceBook = cleanText(raw.source_book || '');
  const isLaserllama = sourceBook.toLowerCase().includes('laserllama');
  const isOfficial = raw.source === 'official';

  const chars = parseCharacteristics(raw.characteristics || '', raw.hit_dice);

  // Lore & multiclassing from <details class="class-description-section">
  let loreBlocks: ClassContentBlock[] = [];
  if (raw.description) {
    const parsedDesc = parseHtmlToBlocks(raw.description);
    if (parsedDesc.length === 1 && parsedDesc[0].type === 'details') {
      loreBlocks = parsedDesc[0].blocks;
    } else {
      loreBlocks = parsedDesc;
    }
  }

  // Base class features
  const features: ClassFeatureDto[] = (raw.level_skills ?? [])
    .map((sk, idx) => {
      const level = parseInt(String(sk.level ?? '1'), 10) || 1;
      const name = cleanText(sk.name || `Умение ${idx + 1}`);
      const blocks = parseHtmlToBlocks(sk.description || '');
      return {
        id: makeAnchorId(`feat-${level}`, name, idx),
        level,
        name,
        blocks
      };
    })
    .sort((a, b) => a.level - b.level);

  const subclassTitle = cleanText(raw.subclass_title || 'Подкласс');
  const progression = parseProgressionTable(raw.general_table || '', features, subclassTitle);

  // Subclasses
  const subclasses: ClassSubclassDto[] = (raw.subclasses ?? []).map((sc, sIdx) => {
    const { name, nameEn } = splitRussianAndEnglishName(sc.name || `Подкласс ${sIdx + 1}`);
    const subId = makeAnchorId('sub', name, sIdx);
    const sourceKind = classifySubclassSource(sc, isLaserllama);
    const descriptionBlocks = parseHtmlToBlocks(sc.description || '');
    const subFeatures: ClassFeatureDto[] = (sc.skills ?? [])
      .map((sk, fIdx) => {
        const level = parseInt(String(sk.level ?? '3'), 10) || 3;
        const fName = cleanText(sk.name || `Умение ${fIdx + 1}`);
        return {
          id: makeAnchorId(`${subId}-f${level}`, fName, fIdx),
          level,
          name: fName,
          blocks: parseHtmlToBlocks(sk.description || '')
        };
      })
      .sort((a, b) => a.level - b.level);

    return {
      id: subId,
      name,
      ...(nameEn ? { nameEn } : {}),
      source: cleanText(sc.source_book || sourceBook),
      sourceKind,
      descriptionBlocks,
      features: subFeatures
    };
  });

  const kindRank: Record<ClassSubclassSourceKind, number> = {
    official: 0,
    laserllama: 1,
    unofficial: 2
  };
  subclasses.sort((a, b) => kindRank[a.sourceKind] - kindRank[b.sourceKind] || a.name.localeCompare(b.name, 'ru'));

  // Infer subclass levels from subclasses if progression table didn't mark all of them
  const subLvlSet = new Set<number>(progression.subclassLevels);
  if (subLvlSet.size === 0 && subclasses.length > 0) {
    for (const sf of subclasses[0].features) {
      subLvlSet.add(sf.level);
    }
  }
  const subclassLevels = [...subLvlSet].sort((a, b) => a - b);

  const primaryAbility =
    PRIMARY_ABILITY_MAP[raw.id] ?? (chars.saves.length > 0 ? chars.saves.join(', ') : 'По выбору');

  const data: ClassCompendiumData = {
    schemaVersion: 1,
    source: sourceBook || (isOfficial ? 'Официальный источник' : 'Homebrew'),
    isLaserllama,
    hitDie: chars.hitDie,
    hitDieValue: chars.hitDieValue,
    ...(chars.hpAt1stLevel ? { hpAt1stLevel: chars.hpAt1stLevel } : {}),
    ...(chars.hpAtHigherLevels ? { hpAtHigherLevels: chars.hpAtHigherLevels } : {}),
    primaryAbility,
    saves: chars.saves,
    proficiencies: {
      armor: chars.armor,
      weapons: chars.weapons,
      tools: chars.tools,
      skills: chars.skills
    },
    ...(chars.startingEquipment.length > 0 ? { startingEquipment: chars.startingEquipment } : {}),
    ...(chars.startingGold ? { startingGold: chars.startingGold } : {}),
    ...(chars.quickBuild ? { quickBuild: chars.quickBuild } : {}),
    subclassTitle,
    subclassLevels,
    ...(loreBlocks.length > 0 ? { loreBlocks } : {}),
    progressionTable: {
      columns: progression.columns,
      rows: progression.rows
    },
    features,
    subclasses
  };

  const groupName = isOfficial
    ? 'Официальные классы'
    : isLaserllama
      ? 'Классы Laserllama'
      : 'Неофициальные классы';

  const subtitleParts = [`Кость хитов ${chars.hitDie}`];
  if (chars.saves.length > 0) subtitleParts.push(`Спасброски: ${chars.saves.join(', ')}`);

  return {
    slug: `rpgd100_cls_${raw.id.replace(/[^a-z0-9_-]+/gi, '_')}`,
    name: cleanText(raw.name),
    nameEn: raw.id,
    groupName,
    subtitle: subtitleParts.join(' • '),
    sourceGroup: (sourceBook || groupName).slice(0, 80),
    homebrew: !isOfficial,
    data
  };
}

async function loadClassesBundle(localFile?: string): Promise<RawRpgdClass[]> {
  let jsSource: string;
  if (localFile && fs.existsSync(localFile)) {
    jsSource = fs.readFileSync(localFile, 'utf8');
  } else {
    try {
      const res = await fetch(RPGD100_CLASSES_URL);
      if (!res.ok) {
        throw new Error(`Failed to fetch ${RPGD100_CLASSES_URL}: ${res.status}`);
      }
      jsSource = await res.text();
    } catch {
      // Fallback to system curl (uses OS trust store on Windows/macOS/Linux)
      jsSource = execFileSync(process.platform === 'win32' ? 'curl.exe' : 'curl', [
        '-fsSL',
        RPGD100_CLASSES_URL
      ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    }
  }

  const sandbox: Record<string, unknown> = {
    window: { location: { search: '', hash: '' }, addEventListener: () => {} },
    document: {
      addEventListener: () => {},
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
    },
    history: { replaceState: () => {} },
    officialSpellLinks: new Proxy({}, { get: () => '' }),
    console,
    URLSearchParams
  };
  vm.createContext(sandbox);
  vm.runInContext(jsSource.replace('const classesData=[', 'globalThis.classesData=['), sandbox);

  const list = sandbox.classesData;
  if (!Array.isArray(list)) {
    throw new Error('classesData array was not found in bundle');
  }
  return list as RawRpgdClass[];
}

function isTargetClass(raw: RawRpgdClass): boolean {
  if (raw.source === 'official') return true;
  return String(raw.source_book || '').toLowerCase().includes('laserllama');
}

const STRUCTURED_CLASS_KEYS = new Set([
  'schemaVersion',
  'source',
  'isLaserllama',
  'hitDie',
  'hitDieValue',
  'hpAt1stLevel',
  'hpAtHigherLevels',
  'primaryAbility',
  'saves',
  'proficiencies',
  'startingEquipment',
  'startingGold',
  'quickBuild',
  'subclassTitle',
  'subclassLevels',
  'loreBlocks',
  'progressionTable',
  'features',
  'subclasses'
]);

async function main() {
  const args = process.argv.slice(2);
  const idsArg = args.find((a) => a.startsWith('--ids='))?.slice('--ids='.length);
  const fileArg = args.find((a) => a.startsWith('--file='))?.slice('--file='.length);
  const importAll = args.includes('--all');

  const targetIds = idsArg
    ? new Set(idsArg.split(',').map((s) => s.trim()).filter(Boolean))
    : null;

  const allClasses = await loadClassesBundle(fileArg);
  const selected = targetIds
    ? allClasses.filter((c) => targetIds.has(c.id))
    : importAll
      ? allClasses
      : allClasses.filter(isTargetClass);

  console.log(`Loaded ${allClasses.length} classes from rpgd100.ru; importing ${selected.length}...`);

  let createdCount = 0;
  let updatedCount = 0;
  let skippedManualCount = 0;

  for (const raw of selected) {
    const converted = convertRawClass(raw);
    const [existing] = await db
      .select()
      .from(compendiumEntries)
      .where(eq(compendiumEntries.slug, converted.slug))
      .limit(1);

    if (!existing) {
      await db.insert(compendiumEntries).values({
        slug: converted.slug,
        category: 'class',
        name: converted.name,
        nameEn: converted.nameEn,
        groupName: converted.groupName,
        subtitle: converted.subtitle,
        sourceGroup: converted.sourceGroup,
        homebrew: converted.homebrew,
        isDeleted: false,
        access: { mode: 'all', accounts: [] },
        data: converted.data as unknown as Record<string, unknown>
      });
      createdCount += 1;
      console.log(
        `  [NEW] ${converted.slug} — ${converted.name} | cols=${converted.data.progressionTable.columns.length} | rows=${converted.data.progressionTable.rows.length} | baseFeatures=${converted.data.features.length} | subclasses=${converted.data.subclasses.length}`
      );
      continue;
    }

    const existingData =
      existing.data && typeof existing.data === 'object'
        ? (existing.data as Record<string, unknown>)
        : {};

    if (existingData.manualOverride === true) {
      skippedManualCount += 1;
      console.log(`  [SKIP manualOverride] ${converted.slug} — ${existing.name}`);
      continue;
    }

    // Preserve any custom DM fields (e.g., dmNotes, custom description) and manual meta overrides
    const preservedExtraData: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(existingData)) {
      if (!STRUCTURED_CLASS_KEYS.has(k)) {
        preservedExtraData[k] = v;
      }
    }

    const mergedData = {
      ...preservedExtraData,
      ...(converted.data as unknown as Record<string, unknown>)
    };

    const keepManualMeta = existingData.manualMetaOverride === true;

    await db
      .update(compendiumEntries)
      .set({
        name: keepManualMeta ? existing.name : converted.name,
        nameEn: converted.nameEn,
        groupName: keepManualMeta ? existing.groupName : converted.groupName,
        subtitle: keepManualMeta ? existing.subtitle : converted.subtitle,
        sourceGroup: keepManualMeta ? existing.sourceGroup : converted.sourceGroup,
        homebrew: converted.homebrew,
        // Preserve existing.access and existing.isDeleted!
        data: mergedData,
        updatedAt: new Date()
      })
      .where(eq(compendiumEntries.slug, converted.slug));

    updatedCount += 1;
    console.log(
      `  [UPD] ${converted.slug} — ${converted.name} | cols=${converted.data.progressionTable.columns.length} | rows=${converted.data.progressionTable.rows.length} | baseFeatures=${converted.data.features.length} | subclasses=${converted.data.subclasses.length}`
    );
  }

  console.log(
    `Done. Created=${createdCount}, Updated=${updatedCount}, SkippedManual=${skippedManualCount}.`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
