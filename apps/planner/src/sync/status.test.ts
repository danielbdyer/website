import { describe, expect, it } from 'vitest';
import { describeSync } from './status';

describe('describeSync', () => {
  it('says an outdated page needs a refresh, and what is waiting', () => {
    expect(describeSync({ state: 'outdated', unsent: 0 })).toBe('out of date, refresh this page');
    expect(describeSync({ state: 'outdated', unsent: 2 })).toBe(
      'out of date, refresh this page to send 2 changes',
    );
  });
});
