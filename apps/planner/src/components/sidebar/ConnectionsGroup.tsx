// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../../store';
import type { CalendarConfig } from '../../types';
import { classes } from './classes';
import { DrawerLink } from './DrawerLink';

/** Shows whether a connection is on, and the provider's name. */
function Provider({ on, name }: { on: boolean; name: string }) {
  return (
    <span className="cal-provider">
      <span className={classes('cal-dot', on && 'on')} />
      {name}
    </span>
  );
}

const calendarName = (calendar: CalendarConfig | undefined) => {
  if (!calendar) return 'Off';
  return calendar.provider === 'google' ? 'Google' : 'Outlook';
};

export function ConnectionsGroup({
  showCalendar,
  showAssistant,
}: {
  showCalendar: () => void;
  showAssistant: () => void;
}) {
  const calendar = useStore((s) => s.data.settings.calendar);
  const geminiKey = useStore((s) => s.data.settings.geminiKey);
  return (
    <div className="settings-group">
      <div className="panel-title">Connections</div>
      <DrawerLink icon="sync" text="Calendar sync" open={showCalendar}>
        <Provider on={!!calendar} name={calendarName(calendar)} />
      </DrawerLink>
      <DrawerLink icon="sparkles" text="Voice & chat" open={showAssistant}>
        <Provider on={!!geminiKey} name={geminiKey ? 'Gemini' : 'Off'} />
      </DrawerLink>
    </div>
  );
}
