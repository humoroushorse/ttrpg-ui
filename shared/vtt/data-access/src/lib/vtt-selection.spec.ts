import { keepSelected, pick } from './vtt-selection';

describe('pick', () => {
  it('replaces the selection, once each', () => {
    expect(pick(['a'], ['b', 'c', 'b'], 'replace')).toEqual(['b', 'c']);
  });

  it('adds to it, keeping the order picked', () => {
    expect(pick(['a', 'b'], ['b', 'c'], 'add')).toEqual(['a', 'b', 'c']);
  });

  it('flips each one', () => {
    expect(pick(['a', 'b'], ['b', 'c'], 'toggle')).toEqual(['a', 'c']);
  });

  it('clears it with nothing picked', () => {
    expect(pick(['a'], [], 'replace')).toEqual([]);
  });
});

describe('keepSelected', () => {
  const tokens = new Map([
    ['a', 1],
    ['c', 3],
  ]);

  it('drops the ones no longer on the scene', () => {
    expect(keepSelected(['a', 'b', 'c'], tokens)).toEqual(['a', 'c']);
  });

  it('keeps the same array when none went, so nothing redraws', () => {
    const ids = ['a', 'c'];
    expect(keepSelected(ids, tokens)).toBe(ids);
  });
});
