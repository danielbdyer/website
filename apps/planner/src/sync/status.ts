// What the sync is doing, for the page to show: a small store of its own, so a status change never
// touches the planner's store or anything drawn from it. Written here, so it meets the house's bar
// from birth.

import { create } from 'zustand';
import type { SyncStatus } from './client';

/** `off`: this build has no server to share with, so the planner is this device's alone. */
export type SyncView = SyncStatus | { readonly state: 'off'; readonly unsent: 0 };

export const useSyncStatus = create<SyncView>(() => ({ state: 'off', unsent: 0 }));

export const showStatus = (status: SyncStatus): void => {
  useSyncStatus.setState(status, true);
};

/** The status in a few plain words, for Settings and for an agent asking. */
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
      return status.unsent > 0 ? `offline, ${waiting} kept here to send` : 'offline';
    }
    case 'on': {
      return status.unsent > 0 ? `on, sending ${waiting}` : 'on, in step';
    }
  }
};
