import { snackbarDurationMs } from './notification.model';

describe('snackbarDurationMs', () => {
  it('gives a plain message 5 s', () => {
    expect(snackbarDurationMs({ message: 'Saved' })).toBe(5000);
    expect(snackbarDurationMs({ message: 'A tip', state: 'info' })).toBe(5000);
  });

  it('keeps one with an action, or an error, until dismissed', () => {
    expect(snackbarDurationMs({ message: 'Copied', actions: [{ label: 'Open' }] })).toBe(0);
    expect(snackbarDurationMs({ message: "Couldn't save", state: 'error' })).toBe(0);
  });

  it("takes the caller's duration, or until-dismissed", () => {
    expect(snackbarDurationMs({ message: "Couldn't save", state: 'error', duration: 8000 })).toBe(8000);
    expect(snackbarDurationMs({ title: 'Read this', duration: 'until-dismissed' })).toBe(0);
  });
});
