// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { classes } from './classes';
import { Icon } from './Icon';

/** The chevron beside a folder, turned down while it is open. */
export function Caret({ open }: { open: boolean }) {
  return (
    <span className={classes('caret', open && 'open')}>
      <Icon name="chevron" className="" />
    </span>
  );
}
