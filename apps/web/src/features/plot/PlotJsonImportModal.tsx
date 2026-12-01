import { useMemo, useRef, useState } from 'react';
import type {
  CampaignQuestItem,
  CampaignQuestStatus,
  CampaignSceneSetItem,
  CampaignSessionItem,
  CampaignSessionStatus,
  SessionEncounterMonster,
  SessionSceneItem,
  SessionSceneKind
} from '@greyhawk/shared';
import {
  Check,
  Copy,
  Download,
  FileJson,
  Sparkles,
  Upload,
  X
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { buildQueryString, type MonstersListResponse } from '../../lib/compendiumApi';

export interface ParsedPlotImport {
  sceneSets: CampaignSceneSetItem[];
  sessions: CampaignSessionItem[];
  quests: CampaignQuestItem[];
}

type PromptTemplateKey = 'sceneSet' | 'session' | 'quests' | 'bundle';

const VALID_SCENE_KINDS: ReadonlySet<string> = new Set(['intro', 'social', 'explore', 'combat', 'climax']);
const VALID_SESSION_STATUSES: ReadonlySet<string> = new Set(['draft', 'ready', 'done']);
const VALID_QUEST_STATUSES: ReadonlySet<string> = new Set(['active', 'background', 'completed', 'failed']);

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

function normalizeMonsters(raw: unknown): SessionEncounterMonster[] {
  if (!Array.isArray(raw)) return [];
  const result: SessionEncounterMonster[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name ?? '').trim();
    if (!name) continue;
    const count = Math.max(1, Math.min(50, Math.trunc(Number(obj.count) || 1)));
    const cr = obj.cr !== undefined && String(obj.cr).trim() ? String(obj.cr).trim() : undefined;
    const monsterId =
      obj.monsterId !== undefined && String(obj.monsterId).trim()
        ? String(obj.monsterId).trim()
        : undefined;
    result.push({ name, count, ...(cr ? { cr } : {}), ...(monsterId ? { monsterId } : {}) });
  }
  return result;
}

function normalizeScene(raw: unknown, idx: number): SessionSceneItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const title = String(obj.title ?? '').trim() || `Сцена ${idx + 1}`;
  const kindRaw = String(obj.kind ?? 'explore').trim();
  const kind: SessionSceneKind = VALID_SCENE_KINDS.has(kindRaw)
    ? (kindRaw as SessionSceneKind)
    : 'explore';

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : uid('scn'),
    title,
    kind,
    done: Boolean(obj.done),
    readAloud: String(obj.readAloud ?? ''),
    dmNotes: String(obj.dmNotes ?? ''),
    encounterMonsters: normalizeMonsters(obj.encounterMonsters)
  };
}

function normalizeSceneSet(raw: unknown, idx: number): CampaignSceneSetItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const title = String(obj.title ?? '').trim() || `Набор сцен #${idx + 1}`;
  const scenesRaw = Array.isArray(obj.scenes) ? obj.scenes : [];
  const scenes = scenesRaw
    .map((s, i) => normalizeScene(s, i))
    .filter((s): s is SessionSceneItem => s !== null);

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : uid('set'),
    title,
    category: String(obj.category ?? 'Общее').trim() || 'Общее',
    description: String(obj.description ?? ''),
    scenes,
    updatedAt: new Date().toISOString()
  };
}

function normalizeSession(raw: unknown, fallbackNum: number): CampaignSessionItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const title = String(obj.title ?? '').trim() || `Сессия #${fallbackNum}`;
  const statusRaw = String(obj.status ?? 'draft').trim();
  const status: CampaignSessionStatus = VALID_SESSION_STATUSES.has(statusRaw)
    ? (statusRaw as CampaignSessionStatus)
    : 'draft';

  const scenesRaw = Array.isArray(obj.scenes) ? obj.scenes : [];
  const scenes = scenesRaw
    .map((s, i) => normalizeScene(s, i))
    .filter((s): s is SessionSceneItem => s !== null);

  const cluesRaw = Array.isArray(obj.clues) ? obj.clues : [];
  const clues = cluesRaw
    .map((c) => {
      if (typeof c === 'string' && c.trim()) {
        return { id: uid('clue'), text: c.trim(), found: false };
      }
      if (c && typeof c === 'object') {
        const co = c as Record<string, unknown>;
        const text = String(co.text ?? '').trim();
        if (!text) return null;
        return {
          id: typeof co.id === 'string' && co.id.trim() ? co.id.trim() : uid('clue'),
          text,
          found: Boolean(co.found)
        };
      }
      return null;
    })
    .filter((c): c is { id: string; text: string; found: boolean } => c !== null);

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : uid('sess'),
    number: Math.max(0, Math.trunc(Number(obj.number) || fallbackNum)),
    title,
    status,
    oerthDate: String(obj.oerthDate ?? ''),
    hook: String(obj.hook ?? ''),
    goals: String(obj.goals ?? ''),
    scenes,
    clues,
    npcs: String(obj.npcs ?? ''),
    loot: String(obj.loot ?? ''),
    recap: String(obj.recap ?? ''),
    updatedAt: new Date().toISOString()
  };
}

function normalizeQuest(raw: unknown, idx: number): CampaignQuestItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const title = String(obj.title ?? '').trim() || `Квест #${idx + 1}`;
  const statusRaw = String(obj.status ?? 'active').trim();
  const status: CampaignQuestStatus = VALID_QUEST_STATUSES.has(statusRaw)
    ? (statusRaw as CampaignQuestStatus)
    : 'active';

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : uid('qst'),
    title,
    status,
    giver: String(obj.giver ?? ''),
    location: String(obj.location ?? ''),
    reward: String(obj.reward ?? ''),
    oerthDate: String(obj.oerthDate ?? ''),
    description: String(obj.description ?? ''),
    dmNotes: String(obj.dmNotes ?? ''),
    updatedAt: new Date().toISOString()
  };
}

export function parsePlotImportJson(
  rawText: string,
  nextSessionNumber: number
): { ok: true; data: ParsedPlotImport } | { ok: false; error: string } {
  const cleaned = stripMarkdownFences(rawText);
  if (!cleaned) {
    return { ok: false, error: 'Вставьте JSON-текст или загрузите .json файл' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return {
      ok: false,
      error: `Ошибка синтаксиса JSON: ${err instanceof Error ? err.message : 'некорректный JSON'}`
    };
  }

  const result: ParsedPlotImport = { sceneSets: [], sessions: [], quests: [] };

  // Case 1: Array at root
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { ok: false, error: 'Массив JSON пустой' };
    }
    const first = parsed[0] as Record<string, unknown> | null;
    if (first && typeof first === 'object' && Array.isArray(first.scenes)) {
      // Array of sceneSets or sessions
      for (let i = 0; i < parsed.length; i += 1) {
        const item = parsed[i] as Record<string, unknown>;
        if ('number' in item || 'hook' in item || 'clues' in item || 'recap' in item) {
          const s = normalizeSession(item, nextSessionNumber + result.sessions.length);
          if (s) result.sessions.push(s);
        } else {
          const set = normalizeSceneSet(item, i);
          if (set) result.sceneSets.push(set);
        }
      }
    } else if (first && typeof first === 'object' && ('readAloud' in first || 'kind' in first || 'encounterMonsters' in first)) {
      // Array of raw scenes -> wrap into a new Scene Set
      const scenes = parsed
        .map((s, i) => normalizeScene(s, i))
        .filter((s): s is SessionSceneItem => s !== null);
      if (scenes.length > 0) {
        result.sceneSets.push({
          id: uid('set'),
          title: `Импортированный набор (${scenes.length} сцен)`,
          category: 'Импорт ИИ',
          description: 'Импортировано из массива сцен JSON',
          scenes,
          updatedAt: new Date().toISOString()
        });
      }
    } else if (first && typeof first === 'object' && ('giver' in first || 'reward' in first || 'description' in first)) {
      for (let i = 0; i < parsed.length; i += 1) {
        const q = normalizeQuest(parsed[i], i);
        if (q) result.quests.push(q);
      }
    } else {
      return { ok: false, error: 'Не удалось распознать элементы массива. Используйте структуру из инструкции.' };
    }
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const hasContainerKeys =
      Array.isArray(obj.sceneSets) || Array.isArray(obj.sessions) || Array.isArray(obj.quests);

    if (hasContainerKeys) {
      if (Array.isArray(obj.sceneSets)) {
        obj.sceneSets.forEach((item, i) => {
          const set = normalizeSceneSet(item, i);
          if (set) result.sceneSets.push(set);
        });
      }
      if (Array.isArray(obj.sessions)) {
        obj.sessions.forEach((item) => {
          const s = normalizeSession(item, nextSessionNumber + result.sessions.length);
          if (s) result.sessions.push(s);
        });
      }
      if (Array.isArray(obj.quests)) {
        obj.quests.forEach((item, i) => {
          const q = normalizeQuest(item, i);
          if (q) result.quests.push(q);
        });
      }
    } else if (Array.isArray(obj.scenes)) {
      if ('number' in obj || 'hook' in obj || 'clues' in obj || 'recap' in obj) {
        const s = normalizeSession(obj, nextSessionNumber);
        if (s) result.sessions.push(s);
      } else {
        const set = normalizeSceneSet(obj, 0);
        if (set) result.sceneSets.push(set);
      }
    } else if ('title' in obj && ('giver' in obj || 'reward' in obj || 'description' in obj)) {
      const q = normalizeQuest(obj, 0);
      if (q) result.quests.push(q);
    } else {
      return {
        ok: false,
        error: 'Объект JSON должен содержать sceneSets, sessions, quests или scenes. Сверьтесь с примером в инструкции.'
      };
    }
  } else {
    return { ok: false, error: 'Корневой элемент JSON должен быть объектом или массивом' };
  }

  const totalCount = result.sceneSets.length + result.sessions.length + result.quests.length;
  if (totalCount === 0) {
    return { ok: false, error: 'В JSON не найдено ни одного набора сцен, сессии или квеста' };
  }

  return { ok: true, data: result };
}

const EXAMPLE_JSON: Record<PromptTemplateKey, string> = {
  sceneSet: JSON.stringify(
    {
      sceneSets: [
        {
          title: 'Дорожные засады и встречи на тракте',
          category: 'Дорога',
          description: 'Готовые сцены для путешествий между городами Фланаэсса (отряд 3–5 уровня).',
          scenes: [
            {
              title: 'Сломанная повозка у брода',
              kind: 'combat',
              readAloud:
                'На повороте грязного тракта вы видите накренившуюся телегу с выломанным колесом. Вокруг тихо, но в кустах у обочины мелькает тень.',
              dmNotes:
                'Проверка Внимательности СЛ 14 (1к20+0) замечает засаду. Если герои подходят ближе — разбойники атакуют. У главаря в сапоге письмо с 1к6+2 золотыми.',
              encounterMonsters: [
                { name: 'Гоблин', count: 4, cr: '1/4' },
                { name: 'Хобгоблин', count: 1, cr: '1/2' }
              ]
            },
            {
              title: 'Странствующий торговец реликвиями',
              kind: 'social',
              readAloud:
                'У костра сидит пожилой полурослик в плаще с десятком звенящих фляг. Он приветливо машет вам кружкой горячего сбитня.',
              dmNotes:
                'Проверка Проницательности СЛ 13 раскрывает, что одна из его безделушек — краденая печать гильдии. Может продать зелье лечения за 45 зм.',
              encounterMonsters: []
            }
          ]
        }
      ]
    },
    null,
    2
  ),
  session: JSON.stringify(
    {
      sessions: [
        {
          number: 1,
          title: 'Тени под Свободным Городом',
          status: 'ready',
          oerthDate: '14 Готовень, 591 ОЛ',
          hook: 'Ночью в таверну вбегает раненый курьер гильдии и роняет запечатанный свиток.',
          goals: 'Выйти на след похитителей в катакомбах и вернуть печать магистрата.',
          npcs: 'Марк Вест (капитан стражи, суров но справедлив)\nЛира (информатор в таверне)',
          loot: '120 зм, зелье лечения (2 шт.), серебряный кинжал',
          clues: [
            { text: 'На свитке стоит клеймо старой канализации под рынком', found: false },
            { text: 'Стражник у ворот видел людей в серых плащах перед рассветом', found: false }
          ],
          scenes: [
            {
              title: 'Встреча в таверне «Зелёный Дракон»',
              kind: 'intro',
              readAloud:
                'Дверь таверны распахивается от порыва ветра, и на пороге падает человек в мокром плаще.',
              dmNotes: 'Проверка Медицины СЛ 12 стабилизирует курьера. При успехе он шепчет пароль.',
              encounterMonsters: []
            },
            {
              title: 'Засада в старом коллекторе',
              kind: 'combat',
              readAloud:
                'Сырые своды подземелья эхом отражают ваши шаги. Впереди вспыхивает тусклый факел.',
              dmNotes: 'Ловушка на полу: спасбросок Ловкости СЛ 13 или 2к6 колющего урона.',
              encounterMonsters: [{ name: 'Скелет', count: 3, cr: '1/4' }]
            }
          ],
          recap: ''
        }
      ]
    },
    null,
    2
  ),
  quests: JSON.stringify(
    {
      quests: [
        {
          title: 'Исчезновение каравана из Дайверса',
          status: 'active',
          giver: 'Купец Ольдрик',
          location: 'Западный тракт',
          reward: '350 зм и скидка 15% в лавке',
          oerthDate: '14 Готовень, 591 ОЛ',
          description: 'Три дня назад на тракте пропал обоз с серебряной рудой.',
          dmNotes: 'Караван увели наёмники, работающие на тайный культ. Следы ведут к заброшенной мельнице.'
        }
      ]
    },
    null,
    2
  ),
  bundle: JSON.stringify(
    {
      sceneSets: [
        {
          title: 'События в таверне',
          category: 'Таверна',
          description: 'Короткие сцены для заполнения пауз в городе.',
          scenes: [
            {
              title: 'Спор наёмников у стойки',
              kind: 'social',
              readAloud: 'Двое здоровяков в кожаных доспехах опрокидывают кружку и хватаются за рукояти.',
              dmNotes: 'Убеждение или Запугивание СЛ 13 успокаивает драку.',
              encounterMonsters: [{ name: 'Бандит', count: 2, cr: '1/8' }]
            }
          ]
        }
      ],
      quests: [
        {
          title: 'Долг трактирщика',
          status: 'background',
          giver: 'Трактирщик Бром',
          location: 'Свободный Город',
          reward: 'Бесплатный ночлег и 80 зм',
          oerthDate: '',
          description: 'Выбить долг с беглого шулера.',
          dmNotes: 'Шулер прячется в доках и готов отдать ценную карту вместо золота.'
        }
      ]
    },
    null,
    2
  )
};

function buildAiPrompt(templateKey: PromptTemplateKey): string {
  const goalDesc: Record<PromptTemplateKey, string> = {
    sceneSet: 'сгенерируй набор готовых сцен (sceneSets) для D&D 5e в сеттинге Greyhawk (Оэрт) по моей теме ниже',
    session: 'сгенерируй готовую игровую сессию (sessions) для D&D 5e в сеттинге Greyhawk (Оэрт) по моей теме ниже',
    quests: 'сгенерируй список квестов и сюжетных веток (quests) для D&D 5e в сеттинге Greyhawk (Оэрт) по моей теме ниже',
    bundle: 'сгенерируй пакет материалов (sceneSets, sessions, quests) для D&D 5e в сеттинге Greyhawk (Оэрт) по моей теме ниже'
  };

  return `Ты — опытный Мастер D&D 5e (сеттинг Greyhawk / Оэрт).
Задача: ${goalDesc[templateKey]}.

СТРОГИЕ ПРАВИЛА ФОРМАТА:
1. Верни ТОЛЬКО валидный JSON (без пояснений до и после, без комментариев).
2. Весь текст — строго на русском языке, без Unicode-эмодзи.
3. Поле "kind" у сцен может быть ТОЛЬКО одним из: "intro", "social", "explore", "combat", "climax".
4. Поле "status" у сессии: "draft" | "ready" | "done". У квеста: "active" | "background" | "completed" | "failed".
5. В "readAloud" пиши яркий атмосферный текст на 2–4 предложения для зачитывания игрокам вслух.
6. В "dmNotes" пиши конкретные СЛ проверок, тактику, секреты и формулы кубов в русском формате (например: 1к20+5, 2к6, 3к8+2) — сайт автоматически сделает их кликабельными.
7. В "encounterMonsters" указывай стандартные русские названия монстров D&D 5e (например: "Гоблин", "Скелет", "Волк", "Бандит"), число "count" и "cr" (например: "1/4", "1", "3"). Если боя нет — передавай [].

ПРИМЕР ТОЧНОЙ СТРУКТУРЫ JSON:
${EXAMPLE_JSON[templateKey]}

МОЯ ТЕМА / ПОЖЕЛАНИЯ:
[Опишите здесь уровень отряда, локацию, настроение и количество сцен]`;
}

async function resolveBestiaryMonsters(data: ParsedPlotImport): Promise<{ data: ParsedPlotImport; matchedCount: number }> {
  const names = new Set<string>();
  const collect = (scenes: SessionSceneItem[]) => {
    for (const sc of scenes) {
      for (const m of sc.encounterMonsters) {
        if (!m.monsterId && m.name.trim()) {
          names.add(m.name.trim());
        }
      }
    }
  };
  data.sceneSets.forEach((s) => collect(s.scenes));
  data.sessions.forEach((s) => collect(s.scenes));

  if (names.size === 0) return { data, matchedCount: 0 };

  const matchMap = new Map<string, { id: string; name: string; cr: string }>();
  await Promise.all(
    Array.from(names).map(async (rawName) => {
      try {
        const res = await apiFetch<MonstersListResponse>(
          `/api/compendium/monsters${buildQueryString({ q: rawName, limit: 5 })}`
        );
        const lower = rawName.toLowerCase();
        const exact =
          res.items.find((m) => m.name.toLowerCase() === lower) ??
          res.items.find((m) => m.name.toLowerCase().includes(lower));
        if (exact) {
          matchMap.set(lower, { id: exact.id, name: exact.name, cr: exact.cr });
        }
      } catch {
        // ignore lookup failures
      }
    })
  );

  let matchedCount = 0;
  const apply = (scenes: SessionSceneItem[]): SessionSceneItem[] =>
    scenes.map((sc) => ({
      ...sc,
      encounterMonsters: sc.encounterMonsters.map((m) => {
        if (m.monsterId) return m;
        const hit = matchMap.get(m.name.trim().toLowerCase());
        if (!hit) return m;
        matchedCount += 1;
        return {
          ...m,
          monsterId: hit.id,
          name: hit.name,
          cr: m.cr || hit.cr
        };
      })
    }));

  return {
    data: {
      sceneSets: data.sceneSets.map((s) => ({ ...s, scenes: apply(s.scenes) })),
      sessions: data.sessions.map((s) => ({ ...s, scenes: apply(s.scenes) })),
      quests: data.quests
    },
    matchedCount
  };
}

export function PlotJsonImportModal({
  open,
  onClose,
  nextSessionNumber,
  currentPlotData,
  onImport
}: {
  open: boolean;
  onClose: () => void;
  nextSessionNumber: number;
  currentPlotData: ParsedPlotImport;
  onImport: (imported: ParsedPlotImport, matchedMonsters: number) => void;
}) {
  const [activeTab, setActiveTab] = useState<'import' | 'guide'>('import');
  const [templateKey, setTemplateKey] = useState<PromptTemplateKey>('sceneSet');
  const [jsonText, setJsonText] = useState('');
  const [linkBestiary, setLinkBestiary] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [copiedWhich, setCopiedWhich] = useState<'prompt' | 'example' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const preview = useMemo(() => {
    if (!jsonText.trim()) return null;
    return parsePlotImportJson(jsonText, nextSessionNumber);
  }, [jsonText, nextSessionNumber]);

  if (!open) return null;

  const aiPrompt = buildAiPrompt(templateKey);
  const exampleJson = EXAMPLE_JSON[templateKey];

  const handleCopy = async (text: string, which: 'prompt' | 'example') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWhich(which);
      window.setTimeout(() => setCopiedWhich(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    const content = await file.text();
    setJsonText(content);
    setActiveTab('import');
  };

  const handleExportCurrent = () => {
    const blob = new Blob([JSON.stringify(currentPlotData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `greyhawk-plot-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmImport = async () => {
    if (!preview || !preview.ok) return;
    setIsImporting(true);
    try {
      let finalData = preview.data;
      let matched = 0;
      if (linkBestiary) {
        const resolved = await resolveBestiaryMonsters(preview.data);
        finalData = resolved.data;
        matched = resolved.matchedCount;
      }
      onImport(finalData, matched);
      setJsonText('');
      onClose();
    } finally {
      setIsImporting(false);
    }
  };

  const totalScenesInSets =
    preview && preview.ok
      ? preview.data.sceneSets.reduce((acc, s) => acc + s.scenes.length, 0)
      : 0;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-dialog"
        style={{
          width: 'min(860px, 96vw)',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            borderBottom: '1px solid var(--border-color)',
            paddingBottom: '10px',
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileJson size={20} style={{ color: 'var(--text-gold)' }} />
            <h2 style={{ margin: 0, fontFamily: 'var(--font-heading)', fontSize: '1.2rem' }}>
              Импорт JSON и инструкция для генерации в ИИ
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button type="button" className="btn btn-sm" onClick={handleExportCurrent}>
              <Download size={14} />
              Экспорт JSON
            </button>
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Закрыть">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'import' ? 'btn-primary' : ''}`}
            onClick={() => setActiveTab('import')}
          >
            <Upload size={14} />
            Импорт JSON
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'guide' ? 'btn-gold' : ''}`}
            onClick={() => setActiveTab('guide')}
          >
            <Sparkles size={14} />
            Инструкция и промпт для ИИ
          </button>
        </div>

        {/* Body */}
        <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', paddingRight: '4px' }}>
          {activeTab === 'import' ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                  Вставьте JSON от ИИ (можно прямо с ```json обёрткой) или загрузите файл. Существующие данные сохранятся.
                </span>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={(e) => void handleFileChange(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={14} />
                    Загрузить .json файл
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setJsonText(EXAMPLE_JSON.sceneSet)}
                  >
                    Вставить пример
                  </button>
                </div>
              </div>

              <textarea
                className="input"
                rows={12}
                style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem', width: '100%' }}
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                placeholder='{"sceneSets": [{"title": "Дорожные встречи", "category": "Дорога", "scenes": [...]}]}'
              />

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={linkBestiary}
                  onChange={(e) => setLinkBestiary(e.target.checked)}
                />
                <span>Автоматически привязать монстров из Бестиария по названию (для статблоков в Трекере боя)</span>
              </label>

              {preview && (
                preview.ok ? (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(34, 197, 94, 0.45)',
                      background: 'rgba(34, 197, 94, 0.1)',
                      fontSize: '0.88rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}
                  >
                    <strong>JSON распознан успешно. Будет добавлено:</strong>
                    <div>
                      Наборов сцен: <strong>{preview.data.sceneSets.length}</strong> (сцен внутри:{' '}
                      <strong>{totalScenesInSets}</strong>) • Сессий:{' '}
                      <strong>{preview.data.sessions.length}</strong> • Квестов:{' '}
                      <strong>{preview.data.quests.length}</strong>
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(239, 68, 68, 0.45)',
                      background: 'rgba(239, 68, 68, 0.1)',
                      fontSize: '0.86rem',
                      color: 'var(--text-crimson)'
                    }}
                  >
                    {preview.error}
                  </div>
                )
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '4px' }}>
                <button type="button" className="btn btn-sm" onClick={onClose}>
                  Отмена
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!preview?.ok || isImporting}
                  onClick={() => void handleConfirmImport()}
                >
                  <Upload size={14} />
                  {isImporting ? 'Импорт и привязка Бестиария...' : 'Импортировать и сохранить'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: '0.88rem', lineHeight: 1.55, color: 'var(--text-main)' }}>
                <strong>Как быстро генерировать наборы сцен, сессии и квесты через ИИ (ChatGPT / Claude / Gemini):</strong>
                <ol style={{ margin: '6px 0 0', paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <li>Выберите нужный формат шаблона ниже и нажмите <strong>«Скопировать промпт для ИИ»</strong>.</li>
                  <li>В конце промпта допишите тему (например: <em>«Сделай 6 сцен для болотного похода, отряд 4 уровня»</em>) и отправьте в ИИ.</li>
                  <li>Скопируйте JSON-ответ ИИ, переключитесь на вкладку <strong>«Импорт JSON»</strong> и нажмите <strong>«Импортировать и сохранить»</strong>.</li>
                </ol>
              </div>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Что генерируем:</span>
                {(
                  [
                    ['sceneSet', 'Набор готовых сцен'],
                    ['session', 'Сессия целиком'],
                    ['quests', 'Квесты и ветки'],
                    ['bundle', 'Пакет (всё сразу)']
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`btn btn-sm ${templateKey === key ? 'btn-gold' : ''}`}
                    onClick={() => setTemplateKey(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '0.86rem' }}>Готовый промпт для ИИ</strong>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void handleCopy(aiPrompt, 'prompt')}
                    >
                      {copiedWhich === 'prompt' ? <Check size={14} /> : <Copy size={14} />}
                      {copiedWhich === 'prompt' ? 'Скопировано' : 'Скопировать промпт для ИИ'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void handleCopy(exampleJson, 'example')}
                    >
                      {copiedWhich === 'example' ? <Check size={14} /> : <Copy size={14} />}
                      {copiedWhich === 'example' ? 'Скопировано' : 'Только пример JSON'}
                    </button>
                  </div>
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    background: 'rgba(0, 0, 0, 0.22)',
                    fontSize: '0.78rem',
                    fontFamily: 'var(--font-mono)',
                    whiteSpace: 'pre-wrap',
                    overflowX: 'auto',
                    maxHeight: '340px'
                  }}
                >
                  {aiPrompt}
                </pre>
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  background: 'rgba(0, 0, 0, 0.14)',
                  fontSize: '0.82rem',
                  lineHeight: 1.5
                }}
              >
                <strong>Подсказка по полям:</strong>
                <ul style={{ margin: '6px 0 0', paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <li><code>kind</code> (тип сцены): <code>intro</code> (Вступление), <code>social</code> (Социалка), <code>explore</code> (Исследование), <code>combat</code> (Бой), <code>climax</code> (Кульминация).</li>
                  <li><code>encounterMonsters</code>: массив <code>{'{ "name": "Гоблин", "count": 3, "cr": "1/4" }'}</code> — при импорте названия автоматически привяжутся к Бестиарию.</li>
                  <li><code>dmNotes</code>: формулы вроде <code>1к20+5</code> или <code>2к6</code> и названия заклинаний автоматически станут интерактивными.</li>
                  <li>Импортер также понимает голый массив сцен <code>[{'{ "title": "...", "readAloud": "..." }'}]</code> — он сам обернёт его в новый набор сцен.</li>
                </ul>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
