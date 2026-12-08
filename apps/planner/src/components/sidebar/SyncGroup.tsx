// Where the planner is kept: on this device alone, or shared with the person's other devices
// through the planner's server (src/sync). Nothing to sign in to here: the server stands behind
// Cloudflare Access, which asks once, at the door. Written here, so it meets the house's bar from birth.
import { describeSync, useSyncStatus } from '../../sync/status';
import { classes } from './classes';

const DOTS = { off: false, connecting: false, offline: 'err', on: 'on' } as const;

/** One quiet line: how the planner is kept, and whether anything is still on its way. */
export function SyncGroup() {
  const status = useSyncStatus();
  return (
    <div className="settings-group">
      <div className="panel-title">Kept</div>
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
