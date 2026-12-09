import { describe, expect, it } from 'vitest';
import { isReplaceable, sourceOf, summarizeWrite } from './pull';

describe('where the log is read from', () => {
  it('reads the server’s export from its address, whatever path is given', () => {
    expect(sourceOf('https://planner.example')).toEqual({
      kind: 'server',
      url: 'https://planner.example/export',
      origin: 'https://planner.example',
    });
    expect(sourceOf('http://localhost:8787/export').kind).toBe('server');
  });

  it('reads anything else as a file', () => {
    expect(sourceOf('~/Downloads/planner-log-2026-12-09.json')).toEqual({
      kind: 'file',
      path: '~/Downloads/planner-log-2026-12-09.json',
    });
  });
});

describe('the folder it makes', () => {
  it('replaces only a folder that holds nothing but what it makes', () => {
    expect(isReplaceable([])).toBe(true);
    expect(isReplaceable(['weeks', 'pages'])).toBe(true);
    expect(isReplaceable(['weeks', 'notes.md'])).toBe(false);
  });

  it('summarizes what it wrote in one line', () => {
    expect(
      summarizeWrite(
        ['pages/a.md', 'weeks/2026-12-07.md'],
        ['2026-12-08T09:00Z', '2026-12-09T07:00Z'],
      ),
    ).toBe('1 week and 1 page, last written 2026-12-09T07:00Z');
    expect(summarizeWrite([], [])).toBe('0 weeks and 0 pages');
  });
});
