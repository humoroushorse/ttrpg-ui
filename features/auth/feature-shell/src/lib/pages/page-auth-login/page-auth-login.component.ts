import { Component, inject, OnInit, ChangeDetectionStrategy, signal } from '@angular/core';
import { finalize } from 'rxjs';

import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { RouterModule } from '@angular/router';
import { AuthService, LOGIN_FAILURE_MESSAGES, loginFailure } from '@ttrpg-ui/features/auth/data-access';
import { Meta, Title } from '@angular/platform-browser';
import { SharedCoreService } from '@ttrpg-ui/shared/core/data-access';

@Component({
  selector: 'lib-page-auth-login',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    MatInputModule,
    MatButtonModule,
    MatTooltipModule,
    MatIconModule,
    MatCardModule,
  ],
  templateUrl: './page-auth-login.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageAuthLoginComponent implements OnInit {
  private readonly meta = inject(Meta);

  private readonly title = inject(Title);

  private readonly sharedCoreService = inject(SharedCoreService);

  public readonly authService = inject(AuthService);

  public p = this.authService.authGuardAuthAppLoginRoute();

  public hidePassword = true;
  /** Why the last try failed, said under the form; null: none yet, or trying again */
  protected readonly failure = signal<string | null>(null);
  protected readonly busy = signal(false);

  public loginForm = new FormGroup({
    username: new FormControl<string>('', { validators: [Validators.required], nonNullable: true }),
    password: new FormControl<string>('', { validators: [Validators.required], nonNullable: true }),
  });

  ngOnInit(): void {
    this.title.setTitle(`Login to Your Account | ${this.sharedCoreService.appTitle}`);
    this.meta.updateTag({
      name: 'description',
      content: `Access your ${this.sharedCoreService.appTitle} account to manage your settings, view content, and more. Enter your username and password to log in.`,
    });
  }

  onSubmit() {
    if (this.loginForm.invalid || this.busy()) return;
    const value = this.loginForm.getRawValue();
    this.failure.set(null);
    this.busy.set(true);
    this.authService
      .postSessionLogin(value.username, value.password)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({ error: (error: unknown) => this.failure.set(LOGIN_FAILURE_MESSAGES[loginFailure(error)]) });
  }
}
