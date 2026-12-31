// Shows where the planner is stored: on this device only, or shared with the person's other devices
// through the planner's server (src/sync). There is no sign-in here: the server is behind
// Cloudflare Access, which asks once.
import { describeSync, useSyncStatus } from '../../sync/status';
import { classes } from './classes';

const DOTS = { off: false, connecting: false, offline: 'err', outdated: 'err', on: 'on' } as const;

/** Shows in one line whether the planner syncs across devices, and whether events are still pending. */
export function SyncGroup() {
  const status = useSyncStatus();
  return (
    <div className="settings-group">
      <div className="panel-title">Sync</div>
      <span className="account-note sync-note" role="status">
        <span className={classes('cal-dot', DOTS[status.state])} />
        {status.state === 'off'
          ? 'On this device only'
          : `Across your devices: ${describeSync(status)}`}
      </span>
      {'refused' in status && status.refused !== undefined && (
        <span className="account-note">The server refused a change: {status.refused}</span>
      )}
    </div>
  );
}
