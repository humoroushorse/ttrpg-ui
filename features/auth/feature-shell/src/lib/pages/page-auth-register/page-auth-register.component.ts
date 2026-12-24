import { afterRenderEffect, ChangeDetectionStrategy, Component, inject, signal, untracked } from '@angular/core';
import { RouterModule } from '@angular/router';
import { email, form, FormField, FormRoot, minLength, required, validate } from '@angular/forms/signals';
import type { FieldTree, TreeValidationResult } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { SharedCoreService } from '@ttrpg-ui/shared/core/data-access';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import {
  AuthService,
  REGISTER_FAILURE_MESSAGES,
  registerFailure,
  type RegisterFailure,
} from '@ttrpg-ui/features/auth/data-access';

interface NewAccount {
  firstName: string;
  lastName: string;
  email: string;
  userName: string;
  password: string;
  passwordVerify: string;
}

/** go_auth refuses shorter ones before asking Keycloak */
const PASSWORD_MIN_LENGTH = 8;

@Component({
  selector: 'lib-page-auth-register',
  imports: [
    RouterModule,
    FormField,
    FormRoot,
    MatInputModule,
    MatButtonModule,
    MatTooltipModule,
    MatCardModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './page-auth-register.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageAuthRegisterComponent {
  private readonly authService = inject(AuthService);

  private readonly appTitle = inject(SharedCoreService).appTitle;

  protected readonly loginRoute = this.authService.authGuardAuthAppLoginRoute;

  protected readonly passwordMinLength = PASSWORD_MIN_LENGTH;

  protected readonly hidePassword = signal(true);

  protected readonly hidePasswordVerify = signal(true);

  /** Why the last try failed, when it's about the whole form (a taken username shows on its field); null: none */
  protected readonly failure = signal<string | null>(null);

  /** the field the server refused, focused once its error shows, so the error is read out with it */
  private readonly refusedField = signal<FieldTree<string> | null>(null);

  private readonly account = signal<NewAccount>({
    firstName: '',
    lastName: '',
    email: '',
    userName: '',
    password: '',
    passwordVerify: '',
  });

  protected readonly registerForm = form(
    this.account,
    (account) => {
      required(account.firstName);
      required(account.lastName);
      required(account.email);
      email(account.email);
      required(account.userName);
      required(account.password);
      minLength(account.password, PASSWORD_MIN_LENGTH);
      required(account.passwordVerify);
      validate(account.passwordVerify, ({ value, valueOf }) =>
        value() && value() !== valueOf(account.password) ? { kind: 'mismatch' } : undefined,
      );
    },
    { submission: { action: async () => this.register(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  constructor() {
    afterRenderEffect(() => {
      const field = this.refusedField();
      if (!field?.().getError('server')) return;
      field().focusBoundControl();
      untracked(() => this.refusedField.set(null));
    });
    pageMeta(() => ({
      title: ['Create a New Account'],
      description: `Join ${this.appTitle} today! Create a new account to get access to all features. Sign up quickly with your email and a secure password.`,
    }));
  }

  /** A failure about one field goes back to the form, which shows it there until the field changes */
  private async register(): Promise<TreeValidationResult> {
    this.failure.set(null);
    const { firstName, lastName, email, userName, password } = this.account();
    try {
      await firstValueFrom(this.authService.register({ firstName, lastName, email, userName, password }));
      return undefined;
    } catch (error: unknown) {
      const failure = registerFailure(error);
      const message = REGISTER_FAILURE_MESSAGES[failure];
      const field = this.fieldFor(failure);
      if (!field) {
        this.failure.set(message);
        return undefined;
      }
      this.refusedField.set(field);
      return { kind: 'server', message, fieldTree: field };
    }
  }

  private fieldFor(failure: RegisterFailure): FieldTree<string> | null {
    switch (failure) {
      case 'username-taken':
        return this.registerForm.userName;
      case 'email-taken':
        return this.registerForm.email;
      case 'weak-password':
        return this.registerForm.password;
      default:
        return null;
    }
  }
}
