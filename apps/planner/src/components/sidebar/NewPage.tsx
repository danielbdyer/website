// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { useNewPage } from './panel';
import { NewPagePanel } from './NewPagePanel';

/** Renders the "New page" button and the panel it opens beside the sidebar. */
export function NewPage() {
  const panel = useNewPage();
  return (
    <>
      <button className="nav-item quiet new-page-btn" onClick={panel.toggle}>
        <Icon name="plus" />
        New page
      </button>
      {panel.open && createPortal(<NewPagePanel panel={panel} />, document.body)}
    </>
  );
}
