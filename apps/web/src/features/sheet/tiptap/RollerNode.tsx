import type { MouseEvent } from 'react';
import { normalizeDiceExpression, resolveDiceFormula } from '@greyhawk/shared';
import {
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  mergeAttributes,
  type NodeViewProps
} from '@tiptap/react';
import { Dices } from 'lucide-react';
import { useLssEditorContext } from './LssEditorContext';

function RollerNodeView({ node }: NodeViewProps) {
  const { derived, onRoll, rollLabelPrefix } = useLssEditorContext();
  const rawExpr = String(node.attrs.dice || node.attrs.formula || node.attrs.text || '').trim();
  const label = String(node.attrs.label || '').trim();

  const resolvedFormula = rawExpr
    ? rawExpr.includes('[')
      ? resolveDiceFormula(rawExpr, derived?.ctx ?? {})
      : normalizeDiceExpression(rawExpr)
    : '';

  const displayText = label
    ? resolvedFormula
      ? `${label}: ${resolvedFormula}`
      : label
    : resolvedFormula || rawExpr || 'Бросок';

  const rollLabel = label
    ? rollLabelPrefix
      ? `${rollLabelPrefix}: ${label}`
      : label
    : rollLabelPrefix || rawExpr || 'Бросок';

  const handleMouseDown = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!resolvedFormula || !onRoll) return;
    onRoll(resolvedFormula, rollLabel);
  };

  return (
    <NodeViewWrapper
      as="span"
      className="lss-roller-wrap"
      data-type="roller"
      contentEditable={false}
      style={{ whiteSpace: 'nowrap' }}
    >
      <button
        type="button"
        className="lss-roller-chip"
        disabled={!resolvedFormula || !onRoll}
        onMouseDown={handleMouseDown}
        onClick={handleClick}
        title={resolvedFormula ? `Бросить ${resolvedFormula}` : 'Бросок'}
        aria-label={resolvedFormula ? `${rollLabel}: бросить ${resolvedFormula}` : 'Бросок'}
      >
        <Dices size={12} />
        <span>{displayText}</span>
      </button>
    </NodeViewWrapper>
  );
}

export const RollerNode = Node.create({
  name: 'roller',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      dice: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-dice') || null,
        renderHTML: (attributes) => (attributes.dice ? { 'data-dice': String(attributes.dice) } : {})
      },
      formula: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-formula') || null,
        renderHTML: (attributes) =>
          attributes.formula ? { 'data-formula': String(attributes.formula) } : {}
      },
      label: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-label') || null,
        renderHTML: (attributes) => (attributes.label ? { 'data-label': String(attributes.label) } : {})
      },
      text: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-text') || null,
        renderHTML: (attributes) => (attributes.text ? { 'data-text': String(attributes.text) } : {})
      }
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="roller"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(
        {
          'data-type': 'roller',
          class: 'lss-roller-wrap'
        },
        HTMLAttributes
      )
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(RollerNodeView);
  }
});
