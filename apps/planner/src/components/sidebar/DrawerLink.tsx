// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { ReactNode } from 'react';
import type { IconName } from './glyphs';
import { Icon } from './Icon';

/** A row in the drawer that opens something, with what it is connected to, if anything. */
export function DrawerLink({
  icon,
  text,
  open,
  children,
}: {
  icon: IconName;
  text: string;
  open: () => void;
  children?: ReactNode;
}) {
  return (
    <button className="nav-item quiet cal-link" onClick={open}>
      <Icon name={icon} />
      <span className="nav-text">{text}</span>
      {children}
    </button>
  );
}
