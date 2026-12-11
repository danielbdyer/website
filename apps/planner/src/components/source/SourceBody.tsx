// A source's parts on its page (EPIC.md Phase 4, "Sources and the outline"), as they came. They are
// drawn with no place to write them back, so nothing on the page edits them. A discussion quotes
// them as it quotes any block.

import type { List } from '../../types';
import { TodoSection } from '../TodoSection';
import './source.css';

export function SourceBody({ list }: { list: List }) {
  return <TodoSection className="doc-body source-body" blocks={list.items} doc />;
}
