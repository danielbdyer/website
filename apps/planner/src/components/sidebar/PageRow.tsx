// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { List } from '../../types';
import { Icon } from './Icon';
import { NavItem } from './NavItem';
import { pageLoc } from '../pageLoc';
import { pageIcon } from './pages';

export function PageRow({ page }: { page: List }) {
  return (
    <NavItem view={{ name: 'list', listId: page.id }} dropLoc={pageLoc(page)} pageId={page.id}>
      <Icon name={pageIcon(page.kind ?? 'doc')} />
      <span className="nav-text">{page.name}</span>
    </NavItem>
  );
}
