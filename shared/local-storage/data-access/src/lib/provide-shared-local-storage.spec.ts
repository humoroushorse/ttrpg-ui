import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { SharedAppEvents } from '@ttrpg-ui/shared/core/data-access';
import { provideSharedLocalStorage } from './provide-shared-local-storage';
import { SharedLocalStorageService } from './service/data-access/shared-local-storage.service';

describe('provideSharedLocalStorage', () => {
  it("clears the user's keys when the session ends, and keeps the device's", () => {
    TestBed.configureTestingModule({ providers: [provideSharedLocalStorage({ namespace: 'session-test' })] });
    const storage = TestBed.inject(SharedLocalStorageService);
    storage.set('draft', 'theirs');
    storage.setPersistent('theme', 'dark');
    TestBed.inject(SharedAppEvents).publish({ type: 'session.ended' });
    expect(storage.get('draft')).toBeNull();
    expect(storage.getPersistent('theme')).toBe('dark');
  });
});
