// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '@tiptap/react';
import {
  computeDerived,
  createBlankCharacter,
  type DerivedSheet,
  type TiptapDoc,
  type TiptapNode
} from '@greyhawk/shared';
import {
  LssRichEditor,
  LSS_DECORATIONS_KEY,
  createLssExtensions,
  normalizeToTiptapDoc
} from '../tiptap';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function buildSampleDerived(opts: { level?: number; wisScore?: number; resCurrent?: number } = {}): DerivedSheet {
  const ch = createBlankCharacter({
    name: 'Каэлен',
    charClass: 'Воин',
    level: opts.level ?? 5
  });
  ch.lss.data.stats.wis.score = opts.wisScore ?? 16; // +3
  ch.lss.data.stats.str.score = 18; // +4
  ch.lss.data.resources = {
    res_second_wind: {
      id: 'res_second_wind',
      name: 'Второе дыхание',
      current: opts.resCurrent ?? 2,
      max: 2,
      isShortRest: true,
      isLongRest: true
    },
    res_action_surge: {
      id: 'res_action_surge',
      name: 'Всплеск действий',
      current: 1,
      max: 1,
      isShortRest: false,
      isLongRest: true
    }
  };
  return computeDerived(ch);
}

function buildLssV2Fixture(): TiptapDoc {
  return {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Боевые умения' }]
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Использование: ' },
          { type: 'resource', attrs: { id: 'res_second_wind' } },
          { type: 'text', text: ' — Сл спасброска ' },
          { type: 'formula', attrs: { formula: '8 + [PROF] + [WIS]' } },
          { type: 'text', text: ', лечение ' },
          { type: 'roller', attrs: { dice: '1d10+[LVL]', label: 'Второе дыхание' } },
          { type: 'text', text: '.' }
        ]
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Бонусный урон 2к6+3, атака +5 к попаданию, и заклинание Огненный шар.'
          }
        ]
      },
      {
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: true },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Проверить доспех' }] }]
          },
          {
            type: 'taskItem',
            attrs: { checked: false },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Купить зелье лечения' }] }]
          }
        ]
      },
      {
        type: 'divider'
      },
      {
        type: 'spoiler',
        content: [
          {
            type: 'spoilerSummary',
            content: [{ type: 'text', text: 'Подробности приёма' }]
          },
          {
            type: 'spoilerContent',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'При критическом попадании добавьте 1d8 урона.' }]
              }
            ]
          }
        ]
      }
    ]
  };
}

function collectNodeTypes(node: TiptapNode | TiptapDoc, out: TiptapNode[] = []): TiptapNode[] {
  if ('type' in node && node.type !== 'doc') {
    out.push(node as TiptapNode);
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      collectNodeTypes(child, out);
    }
  }
  return out;
}

const mountedRoots: Array<{ root: Root; container: HTMLElement }> = [];
const createdEditors: Editor[] = [];

afterEach(() => {
  while (mountedRoots.length > 0) {
    const item = mountedRoots.pop()!;
    act(() => {
      item.root.unmount();
    });
    item.container.remove();
  }
  while (createdEditors.length > 0) {
    const ed = createdEditors.pop()!;
    if (!ed.isDestroyed) ed.destroy();
  }
});

describe('LSS v2 TipTap compatibility', () => {
  it('preserves resource, formula, roller, taskList, divider and spoiler nodes after editing and getJSON()', () => {
    const fixture = buildLssV2Fixture();
    const spellIndex = new Map<string, string>([
      ['огненный шар', 'Огненный шар'],
      ['щит', 'Щит']
    ]);

    const editor = new Editor({
      extensions: createLssExtensions({
        getSpellIndex: () => spellIndex
      }),
      content: fixture
    });
    createdEditors.push(editor);

    // Edit text inside the document without destroying any custom nodes
    editor.commands.focus('end');
    editor.commands.insertContent(' Дополнительная заметка.');

    const serialized = editor.getJSON() as TiptapDoc;
    const allNodes = collectNodeTypes(serialized);

    const resourceNode = allNodes.find((n) => n.type === 'resource');
    expect(resourceNode).toBeDefined();
    expect(resourceNode?.attrs?.id).toBe('res_second_wind');

    const formulaNode = allNodes.find((n) => n.type === 'formula');
    expect(formulaNode).toBeDefined();
    expect(formulaNode?.attrs?.formula).toBe('8 + [PROF] + [WIS]');

    const rollerNode = allNodes.find((n) => n.type === 'roller');
    expect(rollerNode).toBeDefined();
    expect(rollerNode?.attrs?.dice).toBe('1d10+[LVL]');
    expect(rollerNode?.attrs?.label).toBe('Второе дыхание');

    const taskListNode = allNodes.find((n) => n.type === 'taskList');
    expect(taskListNode).toBeDefined();
    const taskItems = allNodes.filter((n) => n.type === 'taskItem');
    expect(taskItems).toHaveLength(2);
    expect(taskItems[0].attrs?.checked).toBe(true);
    expect(taskItems[1].attrs?.checked).toBe(false);

    const dividerNode = allNodes.find((n) => n.type === 'divider');
    expect(dividerNode).toBeDefined();

    const spoilerNode = allNodes.find((n) => n.type === 'spoiler');
    expect(spoilerNode).toBeDefined();
    const summaryNode = allNodes.find((n) => n.type === 'spoilerSummary');
    const contentNode = allNodes.find((n) => n.type === 'spoilerContent');
    expect(summaryNode?.content?.[0]?.text).toBe('Подробности приёма');
    expect(contentNode).toBeDefined();

    // Confirm our edited text is stored in the serialized JSON
    expect(JSON.stringify(serialized)).toContain('Дополнительная заметка.');
  });

  it('auto-decorates dice (XdY / XкY / +N к попаданию) and spells without mutating JSON', () => {
    const fixture = buildLssV2Fixture();
    const spellIndex = new Map<string, string>([['огненный шар', 'Огненный шар']]);
    const onRoll = vi.fn();
    const onSpellClick = vi.fn();

    const host = document.createElement('div');
    document.body.appendChild(host);

    const editor = new Editor({
      element: host,
      extensions: createLssExtensions({
        getSpellIndex: () => spellIndex,
        getRollLabelPrefix: () => 'Умения',
        getOnRoll: () => onRoll,
        getOnSpellClick: () => onSpellClick
      }),
      content: fixture
    });
    createdEditors.push(editor);

    const decoSet = LSS_DECORATIONS_KEY.getState(editor.state);
    expect(decoSet).toBeDefined();
    const allDecos = decoSet ? decoSet.find() : [];
    // Includes 2к6+3, +5 к попаданию, Огненный шар, and 1d8 inside spoilerContent
    expect(allDecos.length).toBe(4);

    // Check rendered DOM decoration spans in top-level paragraphs
    const diceSpans = host.querySelectorAll<HTMLElement>('.lss-deco-dice');
    const formulas = Array.from(diceSpans).map((el) => el.getAttribute('data-dice-formula'));
    expect(formulas).toContain('2d6+3');
    expect(formulas).toContain('1d20+5');

    const spellSpans = host.querySelectorAll<HTMLElement>('.lss-deco-spell');
    expect(spellSpans.length).toBe(1);
    expect(spellSpans[0].getAttribute('data-spell-name')).toBe('Огненный шар');

    // Click decorated dice -> triggers onRoll
    const dice2d6 = Array.from(diceSpans).find((el) => el.getAttribute('data-dice-formula') === '2d6+3');
    expect(dice2d6).toBeDefined();
    dice2d6!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onRoll).toHaveBeenCalledWith('2d6+3', 'Умения: 2к6+3');

    // Click decorated spell -> triggers onSpellClick
    spellSpans[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onSpellClick).toHaveBeenCalledWith('Огненный шар');

    // Ensure JSON document itself has ZERO injected marks or extra nodes for the decorated text
    const json = editor.getJSON() as TiptapDoc;
    const diceParagraph = json.content?.[2];
    expect(diceParagraph?.type).toBe('paragraph');
    expect(diceParagraph?.content).toEqual([
      {
        type: 'text',
        text: 'Бонусный урон 2к6+3, атака +5 к попаданию, и заклинание Огненный шар.'
      }
    ]);

    host.remove();
  });

  it('renders React NodeViews (ResourceNode, FormulaNode, RollerNode, SpoilerNode) and preserves focus on resource +/-', async () => {
    const fixture = buildLssV2Fixture();
    const derivedLvl5 = buildSampleDerived({ level: 5, wisScore: 16, resCurrent: 2 });
    const derivedLvl9 = buildSampleDerived({ level: 9, wisScore: 20, resCurrent: 1 });
    const onStepResource = vi.fn();
    const onRoll = vi.fn();
    const onSpellClick = vi.fn();
    const spellIndex = new Map<string, string>([['огненный шар', 'Огненный шар']]);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    mountedRoots.push({ root, container });

    const editorRef: { current: Editor | null } = { current: null };

    await act(async () => {
      root.render(
        createElement(LssRichEditor, {
          value: fixture,
          derived: derivedLvl5,
          spellIndex,
          onStepResource,
          onRoll,
          onSpellClick,
          fontSize: 13,
          onEditorReady: (ed) => {
            editorRef.current = ed;
          }
        })
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    // Font size propagated to editor wrapper
    const editorWrapper = container.querySelector<HTMLElement>('.lss-rich-editor');
    expect(editorWrapper?.style.fontSize).toBe('13px');

    // ResourceNode renders single-line badge with name, КР badge, and 2 / 2
    const resBadge = container.querySelector<HTMLElement>('.lss-inline-res[data-res-id="res_second_wind"]');
    expect(resBadge).not.toBeNull();
    expect(resBadge?.textContent).toContain('Второе дыхание');
    expect(resBadge?.textContent).toContain('КР');
    expect(resBadge?.textContent).toContain('2 / 2');

    // Clicking decrement button triggers onStepResource and cancels mousedown default (no focus loss)
    const decBtn = resBadge?.querySelector<HTMLButtonElement>('button[aria-label^="Уменьшить"]');
    expect(decBtn).not.toBeNull();
    const mouseDownEvent = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    await act(async () => {
      decBtn!.dispatchEvent(mouseDownEvent);
      decBtn!.click();
    });
    expect(mouseDownEvent.defaultPrevented).toBe(true);
    expect(onStepResource).toHaveBeenCalledWith('res_second_wind', -1);

    // FormulaNode evaluates 8 + PROF(3) + WIS(3) = 14
    const formulaPill = container.querySelector<HTMLElement>('.lss-formula-pill');
    expect(formulaPill?.textContent).toBe('14');

    // RollerNode resolves 1d10+[LVL] -> 1d10+5 and triggers onRoll
    const rollerBtn = container.querySelector<HTMLButtonElement>('.lss-roller-chip');
    expect(rollerBtn?.textContent).toContain('1d10+5');
    await act(async () => {
      rollerBtn!.click();
    });
    expect(onRoll).toHaveBeenCalledWith('1d10+5', 'Второе дыхание');

    // SpoilerNode starts collapsed and opens on toggle click without mutating JSON
    const spoilerEl = container.querySelector<HTMLElement>('.lss-spoiler');
    expect(spoilerEl?.classList.contains('is-collapsed')).toBe(true);
    const spoilerToggle = spoilerEl?.querySelector<HTMLButtonElement>('.lss-spoiler-toggle');
    await act(async () => {
      spoilerToggle!.click();
    });
    expect(spoilerEl?.classList.contains('is-open')).toBe(true);

    // Auto-decorated dice inside mounted SpoilerContent also renders in DOM
    const nestedDice = spoilerEl?.querySelector<HTMLElement>('.lss-deco-dice[data-dice-formula="1d8"]');
    expect(nestedDice).not.toBeNull();

    // Re-render with updated derived (LVL 9 => PROF 4, WIS 20 => +5 => 8 + 4 + 5 = 17)
    await act(async () => {
      root.render(
        createElement(LssRichEditor, {
          value: fixture,
          derived: derivedLvl9,
          spellIndex,
          onStepResource,
          onRoll,
          onSpellClick,
          readOnly: true
        })
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(container.querySelector<HTMLElement>('.lss-formula-pill')?.textContent).toBe('17');
    expect(container.querySelector<HTMLElement>('.lss-roller-chip')?.textContent).toContain('1d10+9');
    expect(container.querySelector<HTMLElement>('.lss-inline-res')?.textContent).toContain('1 / 2');

    // In readOnly mode, +/- buttons are hidden and editor is not editable
    expect(container.querySelectorAll('.lss-res-btn').length).toBe(0);
    expect(editorRef.current?.isEditable).toBe(false);
    expect(container.querySelector<HTMLElement>('.lss-rich-editor')?.style.fontSize).toBe('inherit');
  });

  it('normalizes TextBlockEntry wrappers and legacy spoiler nodes cleanly', () => {
    const normalized = normalizeToTiptapDoc({
      value: {
        data: {
          type: 'doc',
          content: [
            {
              type: 'spoiler',
              attrs: { title: 'Старый спойлер' },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Внутри' }] }]
            }
          ]
        }
      }
    });

    expect(normalized.type).toBe('doc');
    const spoiler = normalized.content?.[0];
    expect(spoiler?.type).toBe('spoiler');
    expect(spoiler?.content?.[0]?.type).toBe('spoilerSummary');
    expect(spoiler?.content?.[0]?.content?.[0]?.text).toBe('Старый спойлер');
    expect(spoiler?.content?.[1]?.type).toBe('spoilerContent');
  });
});
