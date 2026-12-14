import { inject, Injectable } from '@angular/core';
import { MatSnackBar, MatSnackBarConfig } from '@angular/material/snack-bar';
import { map, Observable } from 'rxjs';
import { SharedModels } from '@ttrpg-ui/shared/models';

type Options = SharedModels.Notification.SnackbarOptions;
type Result = SharedModels.Notification.SnackbarResult;

/** Action labels the dismiss button already covers */
const DISMISS_LABELS = new Set(['close', 'ok', 'dismiss']);

@Injectable({
  providedIn: 'root',
})
export class SharedNotificationService {
  private readonly snackBar = inject(MatSnackBar);
  private readonly opener = inject(SharedModels.Notification.SNACKBAR_OPENER, { optional: true });

  /** A snackbar; emits once it's gone, with the label of the action used (null: none) */
  open(options: Options): Observable<Result> {
    if (this.opener) return this.opener(options);
    // no provideSharedSnackbar() (a test): Material's own, with the first action
    const text = [options.title, options.message].filter(Boolean).join(': ');
    const action = options.actions?.[0]?.label;
    return this.snackBar
      .open(text, action ?? 'Dismiss', { duration: SharedModels.Notification.snackbarDurationMs(options) })
      .afterDismissed()
      .pipe(map((dismissed) => (dismissed.dismissedByAction && action ? action : null)));
  }

  /** The older call: a "close" or "OK" action is the dismiss button; config's duration carries over */
  openSnackBar(message: string, action?: string, config?: MatSnackBarConfig) {
    const real = action && !DISMISS_LABELS.has(action.trim().toLowerCase()) ? action : undefined;
    const duration = config?.duration;
    this.open({
      message,
      ...(real ? { actions: [{ label: real }] as const } : {}),
      ...(duration === undefined ? {} : { duration: duration > 0 ? duration : 'until-dismissed' }),
    }).subscribe();
  }
}
