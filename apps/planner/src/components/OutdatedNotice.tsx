// Asks the person to refresh when this page has stopped syncing because it cannot read a newer event
// (src/sync/client.ts). It stays until the refresh, and uses the toast's styles.
import { useSyncStatus } from '../sync/status';

const refresh = () => {
  globalThis.location.reload();
};

export function OutdatedNotice() {
  const outdated = useSyncStatus((status) => status.state === 'outdated');
  if (!outdated) return null;
  return (
    <div className="toast" role="status">
      <span className="toast-text">This page is out of date. Your changes are saved here.</span>
      <button type="button" className="toast-undo" onClick={refresh}>
        Refresh
      </button>
    </div>
  );
}
