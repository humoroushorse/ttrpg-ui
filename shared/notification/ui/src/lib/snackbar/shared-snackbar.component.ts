import {
  ChangeDetectionStrategy,
  Component,
  EnvironmentProviders,
  inject,
  Injectable,
  makeEnvironmentProviders,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {
  MAT_SNACK_BAR_DATA,
  MAT_SNACK_BAR_DEFAULT_OPTIONS,
  MatSnackBar,
  MatSnackBarAction,
  MatSnackBarConfig,
  MatSnackBarRef,
} from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { map, Observable } from 'rxjs';
import { SharedModels } from '@ttrpg-ui/shared/models';

type Options = SharedModels.Notification.SnackbarOptions;
type Result = SharedModels.Notification.SnackbarResult;

const STATE_WORDS: Record<SharedModels.Notification.SnackbarState, string> = {
  info: 'Info',
  success: 'Success',
  warning: 'Warning',
  error: 'Error',
};

/**
 * The app's snackbar: a title and/or a message, up to two actions, and Dismiss at the top right. Short ones keep
 * the action on the text's line; long text, a title or two actions put the actions below it
 */
@Component({
  selector: 'lib-shared-snackbar',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, MatSnackBarAction],
  templateUrl: './shared-snackbar.component.html',
  styleUrl: './shared-snackbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedSnackbarComponent {
  protected readonly data = inject<Options>(MAT_SNACK_BAR_DATA);
  private readonly snackBarRef = inject<MatSnackBarRef<SharedSnackbarComponent>>(MatSnackBarRef);
  protected readonly actions = this.data.actions ?? [];
  protected readonly stacked = !!this.data.title || this.actions.length > 1;
  /** said before the text, as the strip's color doesn't reach a screen reader */
  protected readonly stateWord = this.data.state ? STATE_WORDS[this.data.state] : null;
  /** the label used, for SharedSnackbarService */
  used: string | null = null;

  protected use(action: SharedModels.Notification.SnackbarAction): void {
    this.used = action.label;
    this.snackBarRef.dismissWithAction();
  }

  protected dismiss(): void {
    this.snackBarRef.dismiss();
  }
}

@Injectable({ providedIn: 'root' })
export class SharedSnackbarService {
  private readonly snackBar = inject(MatSnackBar);

  /** Emits once it's gone: the label of the action used, or null */
  open(options: Options): Observable<Result> {
    const ref = this.snackBar.openFromComponent<SharedSnackbarComponent, Options>(SharedSnackbarComponent, {
      data: options,
      duration: SharedModels.Notification.snackbarDurationMs(options),
      politeness: options.state === 'error' || options.state === 'warning' ? 'assertive' : 'polite',
      panelClass: ['g-snackbar', ...(options.state ? [`g-snackbar-${options.state}`] : [])],
    });
    return ref.afterDismissed().pipe(map(() => ref.instance.used));
  }
}

/**
 * The app's snackbars, for its providers: SharedNotificationService opens this component, at `position` (Material's
 * bottom center when left out)
 */
export function provideSharedSnackbar(
  position: Pick<MatSnackBarConfig, 'horizontalPosition' | 'verticalPosition'> = {},
): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: MAT_SNACK_BAR_DEFAULT_OPTIONS, useValue: position },
    {
      provide: SharedModels.Notification.SNACKBAR_OPENER,
      useFactory: () => {
        const snackbars = inject(SharedSnackbarService);
        return (options: Options) => snackbars.open(options);
      },
    },
  ]);
}
