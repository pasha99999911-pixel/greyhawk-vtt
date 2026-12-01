import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import {
  LSS_SPELL_SLUGS,
  plainTextToTiptap,
  type DerivedSheet,
  type TextBlockEntry,
  type TiptapDoc,
  type TiptapNode
} from '@greyhawk/shared';
import Link from '@tiptap/extension-link';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import Underline from '@tiptap/extension-underline';
import {
  EditorContent,
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  mergeAttributes,
  useEditor,
  type Editor,
  type Extensions,
  type NodeViewProps
} from '@tiptap/react';
import { Trash2 } from 'lucide-react';
import StarterKit from '@tiptap/starter-kit';
import { useSpellIndex } from '../../../hooks/useSpellIndex';
import { rollDiceViaApi } from '../../../lib/compendiumApi';
import type { SpellIndex } from '../../../lib/formatters';
import { useUiStore } from '../../../stores/uiStore';
import { FormulaNode } from './FormulaNode';
import {
  LssEditorContext,
  useLssEditorContext,
  type LssEditorRuntimeContextValue
} from './LssEditorContext';
import { LSS_DECORATIONS_KEY, LssAutoDecorations } from './lssDecorations';
import { ResourceNode } from './ResourceNode';
import { RollerNode } from './RollerNode';
import { SpoilerContentNode, SpoilerNode, SpoilerSummaryNode } from './SpoilerNode';
import '../../../styles/lss-editor.css';

function DividerNodeView({ deleteNode }: NodeViewProps) {
  const { readOnly } = useLssEditorContext();

  return (
    <NodeViewWrapper as="div" className="lss-divider-wrap" data-type="divider">
      <hr className="lss-divider" />
      {!readOnly && (
        <button
          type="button"
          className="lss-divider-delete"
          contentEditable={false}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            deleteNode();
          }}
          aria-label="Удалить разделитель"
          title="Удалить разделитель"
        >
          <Trash2 size={12} />
        </button>
      )}
    </NodeViewWrapper>
  );
}

/**
 * Long Story Short v2 uses `{ type: 'divider' }` for horizontal rules alongside `horizontalRule`.
 * Registering it as a dedicated block atom preserves 1:1 round-trip compatibility with LSS JSON.
 */
export const DividerNode = Node.create({
  name: 'divider',
  group: 'block',
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: 'hr.lss-divider' }, { tag: 'hr[data-type="divider"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'hr',
      mergeAttributes(
        {
          'data-type': 'divider',
          class: 'lss-divider'
        },
        HTMLAttributes
      )
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(DividerNodeView);
  },

  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { selection } = editor.state;
        const { $from } = selection;
        if (selection.empty && $from.parentOffset === 0) {
          const prev = $from.nodeBefore;
          if (prev && prev.type.name === 'divider') {
            const from = $from.pos - prev.nodeSize;
            editor.view.dispatch(editor.state.tr.delete(from, $from.pos));
            return true;
          }
          const parentPos = $from.before();
          if (parentPos > 0) {
            const resolved = editor.state.doc.resolve(parentPos);
            const nodeBeforeBlock = resolved.nodeBefore;
            if (nodeBeforeBlock && nodeBeforeBlock.type.name === 'divider') {
              editor.view.dispatch(
                editor.state.tr.delete(parentPos - nodeBeforeBlock.nodeSize, parentPos)
              );
              return true;
            }
          }
        }
        return false;
      }
    };
  }
});

const EMPTY_TIPTAP_DOC: TiptapDoc = {
  type: 'doc',
  content: [{ type: 'paragraph' }]
};

let cachedFallbackSpellIndex: Map<string, string> | null = null;

function getFallbackSpellIndex(): Map<string, string> {
  if (!cachedFallbackSpellIndex) {
    const map = new Map<string, string>();
    for (const [, entry] of Object.entries(LSS_SPELL_SLUGS.bySlug)) {
      const [ru, en] = entry;
      if (ru) map.set(ru.toLowerCase(), ru);
      if (en) map.set(en.toLowerCase(), ru || en);
    }
    cachedFallbackSpellIndex = map;
  }
  return cachedFallbackSpellIndex;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeSpoilerNode(node: TiptapNode): TiptapNode {
  const children = Array.isArray(node.content) ? node.content : [];
  let summaryNode = children.find((c) => c?.type === 'spoilerSummary');
  let contentNode = children.find((c) => c?.type === 'spoilerContent');

  if (summaryNode && contentNode) {
    return {
      ...node,
      content: [
        summaryNode,
        {
          ...contentNode,
          content:
            Array.isArray(contentNode.content) && contentNode.content.length > 0
              ? normalizeNodes(contentNode.content)
              : [{ type: 'paragraph' }]
        }
      ]
    };
  }

  const title = typeof node.attrs?.title === 'string' && node.attrs.title.trim()
    ? node.attrs.title.trim()
    : 'Подробнее';

  if (!summaryNode) {
    summaryNode = {
      type: 'spoilerSummary',
      content: [{ type: 'text', text: title }]
    };
  }

  if (!contentNode) {
    const otherChildren = children.filter(
      (c) => c && c.type !== 'spoilerSummary' && c.type !== 'spoilerContent'
    );
    contentNode = {
      type: 'spoilerContent',
      content:
        otherChildren.length > 0 ? normalizeNodes(otherChildren) : [{ type: 'paragraph' }]
    };
  }

  return {
    ...node,
    content: [summaryNode, contentNode]
  };
}

function normalizeNodes(nodes: TiptapNode[]): TiptapNode[] {
  return nodes
    .filter((n): n is TiptapNode => Boolean(n && typeof n === 'object' && typeof n.type === 'string'))
    .map((node) => {
      if (node.type === 'spoiler') {
        return normalizeSpoilerNode(node);
      }
      if (
        node.type === 'formula' &&
        node.attrs &&
        !node.attrs.formula &&
        typeof node.attrs.expr === 'string'
      ) {
        return {
          ...node,
          attrs: { ...node.attrs, formula: node.attrs.expr }
        };
      }
      if (Array.isArray(node.content)) {
        return { ...node, content: normalizeNodes(node.content) };
      }
      return node;
    });
}

export function normalizeToTiptapDoc(
  input: TiptapDoc | TextBlockEntry | string | null | undefined
): TiptapDoc {
  if (!input) return EMPTY_TIPTAP_DOC;

  if (typeof input === 'string') {
    if (!input.trim()) return EMPTY_TIPTAP_DOC;
    return plainTextToTiptap(input).value.data;
  }

  let rawDoc: TiptapDoc | null = null;
  if (isRecord(input)) {
    if (isRecord(input.value) && isRecord(input.value.data) && input.value.data.type === 'doc') {
      rawDoc = input.value.data as unknown as TiptapDoc;
    } else if (isRecord(input.data) && input.data.type === 'doc') {
      rawDoc = input.data as unknown as TiptapDoc;
    } else if (input.type === 'doc') {
      rawDoc = input as TiptapDoc;
    }
  }

  if (!rawDoc) return EMPTY_TIPTAP_DOC;

  const content = Array.isArray(rawDoc.content) ? normalizeNodes(rawDoc.content) : [];
  return {
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph' }]
  };
}

export interface CreateLssExtensionsOptions {
  getSpellIndex?: () => SpellIndex | null;
  getRollLabelPrefix?: () => string | undefined;
  getOnRoll?: () => ((formula: string, label?: string) => void) | undefined;
  getOnSpellClick?: () => ((spellName: string) => void) | undefined;
}

export function createLssExtensions(options: CreateLssExtensionsOptions = {}): Extensions {
  return [
    StarterKit.configure({
      link: false,
      underline: false
    }),
    Underline,
    Link.configure({
      openOnClick: true,
      autolink: true,
      HTMLAttributes: {
        rel: 'noopener noreferrer nofollow',
        target: '_blank'
      }
    }),
    TaskList.configure({
      HTMLAttributes: {
        class: 'lss-task-list'
      }
    }),
    TaskItem.configure({
      nested: true,
      HTMLAttributes: {
        class: 'lss-task-item'
      }
    }),
    DividerNode,
    ResourceNode,
    FormulaNode,
    RollerNode,
    SpoilerSummaryNode,
    SpoilerContentNode,
    SpoilerNode,
    LssAutoDecorations.configure({
      getSpellIndex: options.getSpellIndex ?? (() => null),
      getRollLabelPrefix: options.getRollLabelPrefix ?? (() => undefined),
      getOnRoll: options.getOnRoll ?? (() => undefined),
      getOnSpellClick: options.getOnSpellClick ?? (() => undefined)
    })
  ];
}

function SpellIndexBridge({ onIndex }: { onIndex: (index: SpellIndex) => void }) {
  const { spellIndex } = useSpellIndex();

  useEffect(() => {
    onIndex(spellIndex);
  }, [spellIndex, onIndex]);

  return null;
}

export interface LssRichEditorProps {
  value: TiptapDoc | TextBlockEntry | string | null | undefined;
  onChange?: (doc: TiptapDoc) => void;
  derived?: DerivedSheet | null;
  onStepResource?: (resourceId: string, delta: number) => void;
  onRoll?: (formula: string, label?: string) => void;
  onSpellClick?: (spellName: string) => void;
  spellIndex?: SpellIndex | null;
  rollLabelPrefix?: string;
  readOnly?: boolean;
  fontSize?: number | string;
  placeholder?: string;
  className?: string;
  onEditorReady?: (editor: Editor | null) => void;
}

export function LssRichEditor({
  value,
  onChange,
  derived = null,
  onStepResource,
  onRoll,
  onSpellClick,
  spellIndex: spellIndexProp,
  rollLabelPrefix,
  readOnly = false,
  fontSize = 'inherit',
  placeholder,
  className,
  onEditorReady
}: LssRichEditorProps) {
  const queryClient = useContext(QueryClientContext);
  const [apiSpellIndex, setApiSpellIndex] = useState<SpellIndex | null>(null);

  const effectiveSpellIndex: SpellIndex | null = useMemo(() => {
    if (spellIndexProp !== undefined) return spellIndexProp;
    if (apiSpellIndex) return apiSpellIndex;
    return getFallbackSpellIndex();
  }, [spellIndexProp, apiSpellIndex]);

  const defaultRoll = useCallback(async (formula: string, label?: string) => {
    const showToast = useUiStore.getState().showToast;
    try {
      const entry = await rollDiceViaApi(formula, label);
      showToast(`${entry.label || entry.formula}: ${entry.total} [${entry.rolls.join(', ')}]`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка броска', 'err');
    }
  }, []);

  const defaultSpellClick = useCallback((spellName: string) => {
    useUiStore.getState().setSpellModalQuery(spellName);
  }, []);

  const effectiveOnRoll = onRoll ?? defaultRoll;
  const effectiveOnSpellClick = onSpellClick ?? defaultSpellClick;

  const spellIndexRef = useRef<SpellIndex | null>(effectiveSpellIndex);
  const rollLabelPrefixRef = useRef<string | undefined>(rollLabelPrefix);
  const onRollRef = useRef<(formula: string, label?: string) => void>(effectiveOnRoll);
  const onSpellClickRef = useRef<(spellName: string) => void>(effectiveOnSpellClick);
  const onChangeRef = useRef<((doc: TiptapDoc) => void) | undefined>(onChange);
  const onEditorReadyRef = useRef<((editor: Editor | null) => void) | undefined>(onEditorReady);

  spellIndexRef.current = effectiveSpellIndex;
  rollLabelPrefixRef.current = rollLabelPrefix;
  onRollRef.current = effectiveOnRoll;
  onSpellClickRef.current = effectiveOnSpellClick;
  onChangeRef.current = onChange;
  onEditorReadyRef.current = onEditorReady;

  const normalizedDoc = useMemo(() => normalizeToTiptapDoc(value), [value]);
  const lastEmittedJsonRef = useRef<string>(JSON.stringify(normalizedDoc));

  const extensions = useMemo(
    () =>
      createLssExtensions({
        getSpellIndex: () => spellIndexRef.current,
        getRollLabelPrefix: () => rollLabelPrefixRef.current,
        getOnRoll: () => onRollRef.current,
        getOnSpellClick: () => onSpellClickRef.current
      }),
    []
  );

  const editor = useEditor({
    extensions,
    content: normalizedDoc,
    editable: !readOnly,
    editorProps: {
      attributes: {
        class: 'lss-prosemirror',
        ...(placeholder ? { 'data-placeholder': placeholder } : {})
      }
    },
    onUpdate({ editor: currentEditor }) {
      const nextDoc = currentEditor.getJSON() as TiptapDoc;
      lastEmittedJsonRef.current = JSON.stringify(nextDoc);
      onChangeRef.current?.(nextDoc);
    }
  });

  useEffect(() => {
    onEditorReadyRef.current?.(editor ?? null);
    return () => {
      onEditorReadyRef.current?.(null);
    };
  }, [editor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (editor.isEditable !== !readOnly) {
      editor.setEditable(!readOnly);
    }
  }, [editor, readOnly]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const incomingJson = JSON.stringify(normalizedDoc);
    if (incomingJson === lastEmittedJsonRef.current) return;
    const currentJson = JSON.stringify(editor.getJSON());
    if (incomingJson === currentJson) {
      lastEmittedJsonRef.current = incomingJson;
      return;
    }
    lastEmittedJsonRef.current = incomingJson;
    editor.commands.setContent(normalizedDoc, { emitUpdate: false });
  }, [editor, normalizedDoc]);

  // Refresh ProseMirror decorations when async spellIndex arrives without touching JSON
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const { view, state } = editor;
    if (!view || view.isDestroyed) return;
    view.dispatch(state.tr.setMeta(LSS_DECORATIONS_KEY, { refresh: true }));
  }, [editor, effectiveSpellIndex]);

  const runtimeContext = useMemo<LssEditorRuntimeContextValue>(
    () => ({
      derived,
      readOnly,
      rollLabelPrefix,
      onStepResource,
      onRoll: effectiveOnRoll,
      onSpellClick: effectiveOnSpellClick
    }),
    [derived, readOnly, rollLabelPrefix, onStepResource, effectiveOnRoll, effectiveOnSpellClick]
  );

  const resolvedFontSize = typeof fontSize === 'number' ? `${fontSize}px` : fontSize;
  const rootClassName = [
    'lss-rich-editor',
    readOnly ? 'is-readonly' : 'is-editable',
    className ?? ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <LssEditorContext.Provider value={runtimeContext}>
      {queryClient !== null && spellIndexProp === undefined && (
        <SpellIndexBridge onIndex={setApiSpellIndex} />
      )}
      <div className={rootClassName} style={{ fontSize: resolvedFontSize }}>
        <EditorContent editor={editor} />
      </div>
    </LssEditorContext.Provider>
  );
}
