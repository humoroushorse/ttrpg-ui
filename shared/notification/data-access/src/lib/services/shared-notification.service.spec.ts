import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { SharedModels } from '@ttrpg-ui/shared/models';

import { SharedNotificationService } from './shared-notification.service';

describe('SharedNotificationService', () => {
  let service: SharedNotificationService;
  let opened: SharedModels.Notification.SnackbarOptions[];

  beforeEach(() => {
    opened = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SharedModels.Notification.SNACKBAR_OPENER,
          useValue: (options: SharedModels.Notification.SnackbarOptions) => {
            opened.push(options);
            return of(null);
          },
        },
      ],
    });
    service = TestBed.inject(SharedNotificationService);
  });

  it("opens through the app's snackbar", () => {
    service.open({ message: 'Copied', state: 'success' }).subscribe();
    expect(opened).toEqual([{ message: 'Copied', state: 'success' }]);
  });

  it('treats a close or OK action as the dismiss button', () => {
    service.openSnackBar('Saved', 'close');
    service.openSnackBar('Saved', 'OK');
    expect(opened).toEqual([{ message: 'Saved' }, { message: 'Saved' }]);
  });

  it('keeps any other action, and the duration given', () => {
    service.openSnackBar('Deleted', 'Undo', { duration: 8000 });
    service.openSnackBar('Read this', undefined, { duration: 0 });
    expect(opened).toEqual([
      { message: 'Deleted', actions: [{ label: 'Undo' }], duration: 8000 },
      { message: 'Read this', duration: 'until-dismissed' },
    ]);
  });
});
