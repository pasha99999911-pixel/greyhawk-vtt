import type { MouseEvent } from 'react';
import {
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  mergeAttributes,
  type NodeViewProps
} from '@tiptap/react';
import { Minus, Plus } from 'lucide-react';
import { useLssEditorContext } from './LssEditorContext';

function ResourceNodeView({ node }: NodeViewProps) {
  const { derived, readOnly, onStepResource } = useLssEditorContext();
  const id = String(node.attrs.id ?? '');
  const resource = id ? derived?.resources?.[id] : undefined;

  const preventFocusLoss = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
  };

  if (!resource) {
    return (
      <NodeViewWrapper
        as="span"
        className="lss-inline-res is-missing"
        data-type="resource"
        data-res-id={id}
        contentEditable={false}
        style={{ whiteSpace: 'nowrap' }}
        title={id ? `Ресурс не найден: ${id}` : 'Ресурс'}
      >
        <span className="lss-res-name">[Ресурс]</span>
      </NodeViewWrapper>
    );
  }

  const max = Math.max(0, Number(resource.resolvedMax ?? resource.max) || 0);
  const current = Math.max(0, Number(resource.current) || 0);
  const restHint = resource.isShortRest ? 'КР' : resource.isLongRest ? 'ДР' : '';
  const restTitle = resource.isShortRest
    ? 'Восстанавливается на коротком отдыхе'
    : resource.isLongRest
      ? 'Восстанавливается на длинном отдыхе'
      : '';

  const canDecrement = !readOnly && Boolean(onStepResource) && current > 0;
  const canIncrement = !readOnly && Boolean(onStepResource) && (max === 0 || current < max);

  const handleStep = (delta: number) => (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (readOnly || !onStepResource || !id) return;
    onStepResource(id, delta);
  };

  return (
    <NodeViewWrapper
      as="span"
      className="lss-inline-res"
      data-type="resource"
      data-res-id={id}
      contentEditable={false}
      style={{ whiteSpace: 'nowrap' }}
    >
      <span className="lss-res-name">{resource.name || 'Ресурс'}</span>
      {restHint && (
        <span className="lss-res-rest" title={restTitle}>
          {restHint}
        </span>
      )}
      {!readOnly && (
        <button
          type="button"
          className="lss-res-btn"
          disabled={!canDecrement}
          onMouseDown={preventFocusLoss}
          onClick={handleStep(-1)}
          title="Уменьшить ресурс"
          aria-label={`Уменьшить ${resource.name || 'ресурс'}`}
        >
          <Minus size={11} />
        </button>
      )}
      <span className="lss-res-val">
        {current}
        {max > 0 ? ` / ${max}` : ''}
      </span>
      {!readOnly && (
        <button
          type="button"
          className="lss-res-btn"
          disabled={!canIncrement}
          onMouseDown={preventFocusLoss}
          onClick={handleStep(1)}
          title="Увеличить ресурс"
          aria-label={`Увеличить ${resource.name || 'ресурс'}`}
        >
          <Plus size={11} />
        </button>
      )}
    </NodeViewWrapper>
  );
}

export const ResourceNode = Node.create({
  name: 'resource',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-res-id') || element.getAttribute('id') || null,
        renderHTML: (attributes) => (attributes.id ? { 'data-res-id': String(attributes.id) } : {})
      }
    };
  },

  parseHTML() {
    return [
      { tag: 'span[data-type="resource"]' },
      { tag: 'span.lss-inline-res[data-res-id]' }
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(
        {
          'data-type': 'resource',
          class: 'lss-inline-res'
        },
        HTMLAttributes
      )
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ResourceNodeView);
  }
});
