import { useState, type MouseEvent } from 'react';
import {
  Node,
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  mergeAttributes,
  type NodeViewProps
} from '@tiptap/react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useLssEditorContext } from './LssEditorContext';

function SpoilerNodeView({ node }: NodeViewProps) {
  const { readOnly } = useLssEditorContext();
  const [isOpen, setIsOpen] = useState<boolean>(() => Boolean(node.attrs.open));

  const toggle = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setIsOpen((prev) => !prev);
  };

  const preventFocusLoss = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const handleContainerClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!readOnly) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-type="spoiler-summary"]')) {
      setIsOpen((prev) => !prev);
    }
  };

  return (
    <NodeViewWrapper
      as="div"
      className={`lss-spoiler ${isOpen ? 'is-open' : 'is-collapsed'}`}
      data-type="spoiler"
      data-open={isOpen ? 'true' : 'false'}
      onClick={handleContainerClick}
    >
      <button
        type="button"
        className="lss-spoiler-toggle"
        contentEditable={false}
        onMouseDown={preventFocusLoss}
        onClick={toggle}
        aria-expanded={isOpen}
        title={isOpen ? 'Свернуть спойлер' : 'Раскрыть спойлер'}
      >
        {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      <NodeViewContent className="lss-spoiler-inner" />
    </NodeViewWrapper>
  );
}

export const SpoilerSummaryNode = Node.create({
  name: 'spoilerSummary',
  content: 'inline*',
  defining: true,
  isolating: true,

  parseHTML() {
    return [{ tag: 'summary' }, { tag: 'div[data-type="spoiler-summary"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(
        {
          'data-type': 'spoiler-summary',
          class: 'lss-spoiler-summary'
        },
        HTMLAttributes
      ),
      0
    ];
  }
});

export const SpoilerContentNode = Node.create({
  name: 'spoilerContent',
  content: 'block+',
  defining: true,
  isolating: true,

  parseHTML() {
    return [{ tag: 'div[data-type="spoiler-content"]' }, { tag: 'div.lss-spoiler-body' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(
        {
          'data-type': 'spoiler-content',
          class: 'lss-spoiler-content'
        },
        HTMLAttributes
      ),
      0
    ];
  }
});

export const SpoilerNode = Node.create({
  name: 'spoiler',
  group: 'block',
  content: 'spoilerSummary spoilerContent',
  defining: true,
  isolating: true,

  addAttributes() {
    return {
      open: {
        default: false,
        parseHTML: (element) =>
          element.hasAttribute('open') || element.getAttribute('data-open') === 'true',
        renderHTML: (attributes) => (attributes.open ? { 'data-open': 'true' } : {})
      }
    };
  },

  parseHTML() {
    return [{ tag: 'details.lss-spoiler' }, { tag: 'div[data-type="spoiler"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(
        {
          'data-type': 'spoiler',
          class: 'lss-spoiler'
        },
        HTMLAttributes
      ),
      0
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SpoilerNodeView);
  }
});
