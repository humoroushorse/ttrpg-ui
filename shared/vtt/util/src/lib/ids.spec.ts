import { newId } from './ids';

describe('newId', () => {
  it('makes a UUIDv7 with the time first', () => {
    const id = newId(0x0190_0000_0001);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(id.slice(0, 13)).toBe('01900000-0001');
  });

  it('sorts later ids later', () => {
    expect(newId(1_800_000_000_000) < newId(1_800_000_000_001)).toBe(true);
  });
});
