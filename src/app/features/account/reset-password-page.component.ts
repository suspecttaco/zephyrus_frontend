import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from "@angular/core";
import { form, FormField, required, submit } from "@angular/forms/signals";
import { Router, RouterLink } from "@angular/router";
import { ApiClient, describeApiError, toApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { AlertComponent } from "@app/shared/alert/alert.component";
import { buttonClasses, ButtonComponent } from "@app/shared/button/button.component";
import { Countdown } from "@app/shared/countdown/countdown";
import { PasswordFieldComponent } from "@app/shared/form-field/password-field.component";
import { bindServerErrors } from "@app/shared/form-field/server-errors";
import { firstValueFrom } from "rxjs";
import { ACCOUNT_TEXTS, PASSWORD_MESSAGES } from "@app/shared/account/account-texts";
import { LinkPageComponent } from "@app/shared/link-page/link-page.component";
import { focusTitleOnChange, takeLinkToken } from "@app/shared/link-page/link-page";

type State = "loading" | "form" | "invalid" | "closing";

export const CLOSE_SECONDS = 5;
const DEFAULT_RETRY_SECONDS = 60;
const TITLES: Record<State, string> = {
    loading: ACCOUNT_TEXTS.loading,
    form: ACCOUNT_TEXTS.resetTitle,
    invalid: ACCOUNT_TEXTS.invalidTitle,
    closing: ACCOUNT_TEXTS.resetDoneTitle,
};

@Component({
    selector: "zx-reset-password-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, FormField, LinkPageComponent, PasswordFieldComponent, RouterLink],
    host: { class: "block" },
    template: `
        <zx-link-page>
            <h1
                id="link-title"
                tabindex="-1"
                class="font-headline text-headline-md text-on-surface text-balance focus:outline-none"
                aria-live="polite"
            >
                {{ titles[state()] }}
            </h1>
            @switch (state()) {
                @case ("form") {
                    <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                        @if (failure(); as message) {
                            <zx-alert variant="error">{{ message }}</zx-alert>
                        }
                        @if (wait.active()) {
                            <zx-alert variant="error" icon="lock_clock">
                                {{ texts.tooMany }}
                                <span class="tabular-nums" aria-live="off" data-testid="retry-clock">{{
                                    wait.clock()
                                }}</span>.
                            </zx-alert>
                        }
                        <zx-password-field
                            [label]="texts.newPassword"
                            [hint]="texts.passwordHint"
                            autocomplete="new-password"
                            [formField]="passwordForm.newPassword"
                        />
                        <button
                            zxButton
                            type="submit"
                            [blocked]="wait.active()"
                            [loading]="passwordForm().submitting()"
                            [loadingLabel]="texts.saving"
                        >
                            {{ retrying() && !wait.active() ? texts.retry : texts.savePassword }}
                        </button>
                    </form>
                }
                @case ("invalid") {
                    <p class="text-body-md text-on-surface-variant text-pretty">
                        {{ texts.invalidBody }}
                        @if (missing) {
                            {{ texts.reopen }}
                        }
                    </p>
                    @if (auth.isAuthenticated()) {
                        <a [class]="primary" routerLink="/perfil">{{ texts.goProfile }}</a>
                    } @else {
                        <a [class]="primary" routerLink="/acceso" [queryParams]="{ modo: 'recuperar' }">{{
                            texts.newLink
                        }}</a>
                    }
                }
                @case ("closing") {
                    <p class="text-body-md text-on-surface-variant" aria-hidden="true" data-testid="closing-clock">
                        {{ texts.closingIn(closing.remaining()) }}
                    </p>
                    <p class="sr-only" role="status">{{ texts.closingIn(closeSeconds) }}</p>
                }
                @default {
                    <div
                        role="progressbar"
                        [attr.aria-label]="titles.loading"
                        class="h-1 w-full overflow-hidden rounded-full bg-surface-container"
                    >
                        <div class="zx-indeterminate h-full w-2/5 rounded-full bg-primary"></div>
                    </div>
                }
            }
        </zx-link-page>
    `,
})
export class ResetPasswordPageComponent {
    private readonly api = inject(ApiClient);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);
    protected readonly auth = inject(AuthService);

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly titles = TITLES;
    protected readonly primary = buttonClasses("primary");
    protected readonly closeSeconds = CLOSE_SECONDS;
    protected readonly state = signal<State>("loading");
    protected readonly failure = signal<string | null>(null);
    private readonly failedOnce = signal(false);
    protected readonly retrying = computed(() => this.failedOnce());
    protected readonly wait = new Countdown(this.destroyRef);
    protected readonly closing = new Countdown(this.destroyRef);
    private readonly link = takeLinkToken();
    protected readonly missing = this.link.token === null;
    private readonly model = signal({ newPassword: "" });
    protected readonly passwordForm = form(this.model, (path) => {
        required(path.newPassword, { message: ACCOUNT_TEXTS.newRequired });
    });

    constructor() {
        focusTitleOnChange(this.state);
        void this.start();
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.wait.active()) {
            return;
        }
        this.failure.set(null);
        const succeeded = await submit(this.passwordForm, {
            action: async () => this.attempt(),
            onInvalid: () => {
                this.passwordForm.newPassword().focusBoundControl();
            },
        });
        if (!succeeded && this.state() === "form") {
            this.passwordForm.newPassword().focusBoundControl();
        }
    }

    private async start(): Promise<void> {
        await this.link.cleaned;
        await this.auth.ready;
        this.state.set(this.missing ? "invalid" : "form");
    }

    private async attempt() {
        const token = this.link.token ?? "";
        try {
            await firstValueFrom(
                this.api.post("/auth/password-recovery/confirm", {
                    body: { token, newPassword: this.model().newPassword },
                }),
            );
        } catch (caught) {
            const error = toApiError(caught);
            if (error.status === 400 && error.details.some((detail) => detail.field === "newPassword")) {
                return bindServerErrors(error, this.passwordForm, PASSWORD_MESSAGES).errors;
            }
            if (error.status === 400 || error.status === 422) {
                this.state.set("invalid");
            } else if (error.status === 429) {
                this.wait.start(error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
                this.failedOnce.set(true);
            } else {
                this.failure.set(describeApiError(error));
                this.failedOnce.set(true);
            }
            return undefined;
        }
        this.close();
        return undefined;
    }

    // El enlace no dice de qué cuenta es: se cierra la sesión de este navegador, sea cual sea, avisando antes.
    private close(): void {
        if (!this.auth.isAuthenticated()) {
            this.leave();
            return;
        }
        this.state.set("closing");
        this.closing.start(CLOSE_SECONDS);
        let pending = true;
        const finish = () => {
            if (pending) {
                pending = false;
                clearTimeout(timer);
                this.leave();
            }
        };
        const timer = setTimeout(finish, CLOSE_SECONDS * 1000);
        // Salir de la página antes de tiempo no debe dejar abierta la sesión.
        this.destroyRef.onDestroy(finish);
    }

    private leave(): void {
        void this.auth.logout();
        void this.router.navigate(["/acceso"], { queryParams: { motivo: "restablecida" }, replaceUrl: true });
    }
}
