// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useSync, type SyncStatus } from '../../sync';
import { SignInForm } from '../AccountSettings';
import { classes } from './classes';
import type { Drawer } from './drawer';

/** The dot beside "Logged in": green while the account syncs, red when the last sync failed. */
const SYNC_DOT: Record<SyncStatus, string | false> = {
  unconfigured: false,
  'signed-out': false,
  syncing: false,
  synced: 'on',
  error: 'err',
};

/** Signed out: one big Sign in, which unfolds the form right here. */
function SignIn({ drawer }: { drawer: Drawer }) {
  if (drawer.signIn)
    return (
      <div className="settings-signin">
        <div className="panel-title">Sign in</div>
        <SignInForm
          compact
          onDone={() => drawer.setSignIn(false)}
          onCancel={() => drawer.setSignIn(false)}
        />
      </div>
    );
  return (
    <>
      <button className="primary-btn sign-in-btn" onClick={() => drawer.setSignIn(true)}>
        Sign in
      </button>
      <span className="account-note">Sync across your devices</span>
    </>
  );
}

/** The account comes first: one big sign-in, or a quiet "logged in" that opens the account panel. */
export function AccountGroup({ drawer, showAccount }: { drawer: Drawer; showAccount: () => void }) {
  const sync = useSync();
  if (sync.status === 'unconfigured') return null;
  return (
    <div className="settings-group">
      {sync.status === 'signed-out' ? (
        <SignIn drawer={drawer} />
      ) : (
        <button
          className="ghost-btn account-btn"
          title={sync.email ? `Signed in as ${sync.email}` : 'Signed in'}
          onClick={showAccount}
        >
          <span className={classes('cal-dot', SYNC_DOT[sync.status])} />
          Logged in
        </button>
      )}
    </div>
  );
}
