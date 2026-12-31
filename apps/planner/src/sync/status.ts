// The sync status shown on the page. It has its own small store, so a status change never updates
// the planner's store or anything derived from it.

import { create } from 'zustand';
import type { SyncStatus } from './client';

/** `off` means this build has no sync server, so the planner stays on this device. */
export type SyncView = SyncStatus | { readonly state: 'off'; readonly unsent: 0 };

export const useSyncStatus = create<SyncView>(() => ({ state: 'off', unsent: 0 }));

export const showStatus = (status: SyncStatus): void => {
  useSyncStatus.setState(status, true);
};

/** Describes the status in a few words, for Settings and for agents. */
export const describeSync = (status: SyncView): string => {
  const waiting = status.unsent === 1 ? '1 change' : `${String(status.unsent)} changes`;
  switch (status.state) {
    case 'off': {
      return 'this device only';
    }
    case 'connecting': {
      return 'connecting';
    }
    case 'offline': {
      return status.unsent > 0 ? `offline, ${waiting} waiting to send` : 'offline';
    }
    case 'outdated': {
      return status.unsent > 0
        ? `out of date, refresh this page to send ${waiting}`
        : 'out of date, refresh this page';
    }
    case 'on': {
      return status.unsent > 0 ? `on, sending ${waiting}` : 'on, up to date';
    }
  }
};
