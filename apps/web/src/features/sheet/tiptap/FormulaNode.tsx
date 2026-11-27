import { evalFormula } from '@greyhawk/shared';
import {
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  mergeAttributes,
  type NodeViewProps
} from '@tiptap/react';
import { useLssEditorContext } from './LssEditorContext';

function FormulaNodeView({ node }: NodeViewProps) {
  const { derived } = useLssEditorContext();
  const formula = String(node.attrs.formula ?? '').trim();
  const computed = evalFormula(formula, derived?.ctx ?? {}, 0);

  return (
    <NodeViewWrapper
      as="span"
      className="lss-formula-pill"
      data-type="formula"
      data-formula={formula}
      contentEditable={false}
      style={{ whiteSpace: 'nowrap' }}
      title={formula ? `Формула: ${formula}` : 'Формула'}
    >
      {computed}
    </NodeViewWrapper>
  );
}

export const FormulaNode = Node.create({
  name: 'formula',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      formula: {
        default: '',
        parseHTML: (element) =>
          element.getAttribute('data-formula') || element.getAttribute('formula') || '',
        renderHTML: (attributes) => ({
          'data-formula': String(attributes.formula ?? '')
        })
      }
    };
  },

  parseHTML() {
    return [
      { tag: 'span[data-type="formula"]' },
      { tag: 'span.lss-formula-pill[data-formula]' }
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(
        {
          'data-type': 'formula',
          class: 'lss-formula-pill'
        },
        HTMLAttributes
      )
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(FormulaNodeView);
  }
});
