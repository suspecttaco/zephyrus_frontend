import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    effect,
    inject,
    input,
    linkedSignal,
    output,
    signal,
    untracked,
} from "@angular/core";
import { form, FormField, required, submit } from "@angular/forms/signals";
import { Router } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService, safeReturnUrl } from "@app/core/auth";
import {
    AlertComponent,
    ButtonComponent,
    CheckboxComponent,
    bindServerErrors,
    injectIsPhone,
    PasswordFieldComponent,
    TextFieldComponent,
} from "@app/shared";
import { AUTH_TEXTS, LOGIN_MESSAGES } from "./auth-texts";
import { focusFirstInvalid } from "./form-focus";
import { Countdown } from "@app/shared/countdown/countdown";

const DEFAULT_RETRY_SECONDS = 60;

@Component({
    selector: "zx-login-form",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CheckboxComponent,
        FormField,
        PasswordFieldComponent,
        TextFieldComponent,
    ],
    template: `
        <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
            @if (formError(); as message) {
                <zx-alert variant="error">{{ message }}</zx-alert>
            }
            @if (lockout.active()) {
                <zx-alert variant="error" icon="lock_clock">
                    {{ texts.lockout }}
                    <span class="block" aria-live="off"
                        >Vuelve a intentarlo en <span data-testid="lockout-clock">{{ lockout.clock() }}</span></span
                    >
                </zx-alert>
            }
            <zx-text-field
                label="Correo electrónico"
                type="email"
                autocomplete="username"
                placeholder="tu@correo.com"
                [formField]="loginForm.email"
            />
            <zx-password-field
                label="Contraseña"
                autocomplete="current-password"
                [placeholder]="phone() ? 'Tu contraseña' : '••••••••'"
                [formField]="loginForm.password"
            />
            <button
                type="button"
                class="-mt-gutter-xs inline-flex min-h-11 items-center self-end rounded px-gutter-xs font-label text-label-lg text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                (click)="forgot.emit(model().email)"
            >
                ¿Olvidaste tu contraseña?
            </button>
            <zx-checkbox
                [label]="texts.remember"
                [hint]="phone() ? texts.rememberHintPhone : texts.rememberHint"
                [formField]="loginForm.remember"
            />
            <button
                zxButton
                type="submit"
                [loading]="loginForm().submitting()"
                [blocked]="lockout.active()"
                loadingLabel="Entrando…"
            >
                Entrar
                @if (phone()) {
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
                }
            </button>
            <p class="sr-only" aria-live="polite">{{ lockout.announcement() }}</p>
        </form>
    `,
})
export class LoginFormComponent {
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);

    readonly returnTo = input<string | null>(null);

    readonly initialEmail = input("");
    readonly forgot = output<string>();

    protected readonly texts = AUTH_TEXTS;
    protected readonly phone = injectIsPhone();
    protected readonly lockout = new Countdown(inject(DestroyRef));
    protected readonly formError = signal<string | null>(null);
    protected readonly model = linkedSignal(() => ({ email: this.initialEmail(), password: "", remember: false }));
    protected readonly loginForm = form(this.model, (path) => {
        required(path.email, { message: AUTH_TEXTS.emailRequired });
        required(path.password, { message: AUTH_TEXTS.passwordRequired });
    });

    constructor() {
        effect(() => {
            this.loginForm.email().value();
            untracked(() => {
                this.lockout.cancel();
            });
        });
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.lockout.active()) {
            return;
        }
        this.formError.set(null);
        const succeeded = await submit(this.loginForm, {
            action: async () => this.attempt(),
            onInvalid: () => {
                focusFirstInvalid(this.loginForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.loginForm);
        }
    }

    private async attempt() {
        const { email, password, remember } = this.model();
        try {
            await this.auth.login({ email, password, remember });
        } catch (error) {
            return this.handleError(error);
        }
        await this.router.navigateByUrl(safeReturnUrl(this.returnTo()) ?? "/", { replaceUrl: true });
        return undefined;
    }

    private handleError(error: unknown) {
        if (!(error instanceof ApiError)) {
            this.formError.set(describeApiError(error));
            return undefined;
        }
        if (error.status === 401) {
            this.formError.set(AUTH_TEXTS.loginFailed);
            this.model.update((value) => ({ ...value, password: "" }));
            this.loginForm.password().focusBoundControl();
            return undefined;
        }
        if (error.status === 429) {
            this.lockout.start(error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
            return undefined;
        }
        if (error.status === 400 && error.details.length > 0) {
            const bound = bindServerErrors(error, this.loginForm, LOGIN_MESSAGES);
            if (bound.unbound.length > 0) {
                this.formError.set(describeApiError(error));
            }
            return bound.errors;
        }
        this.formError.set(describeApiError(error));
        return undefined;
    }
}
