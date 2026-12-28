import { DIALOG_DATA } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from "@angular/core";
import { form, FormField, required, submit } from "@angular/forms/signals";
import { ApiClient, describeApiError, toApiError, type ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { AuthMethodsStore } from "@app/core/auth/auth-methods";
import { EXTERNAL_NAVIGATION } from "@app/core/auth/external-navigation";
import { accountRejectionOf } from "@app/shared/account/account-rejection-of";
import { ACCOUNT_TEXTS } from "@app/shared/account/account-texts";
import { currentPasswordProblem } from "@app/shared/account/email-code/email-code-texts";
import { EmailNotVerifiedComponent } from "@app/shared/account/email-code/email-not-verified.component";
import { injectReloadUser } from "@app/shared/account/reload-user";
import { ResendVerificationComponent } from "@app/shared/account/resend-verification.component";
import { AlertComponent } from "@app/shared/alert/alert.component";
import { buttonClasses, ButtonComponent } from "@app/shared/button/button.component";
import { Countdown } from "@app/shared/countdown/countdown";
import { PasswordFieldComponent } from "@app/shared/form-field/password-field.component";
import { bindServerErrors } from "@app/shared/form-field/server-errors";
import { ModalFrameComponent } from "@app/shared/modal/modal-frame.component";
import type { ModalData } from "@app/shared/modal/modal-session";
import { firstValueFrom } from "rxjs";
import { CURRENT_PASSWORD_MESSAGES, GOOGLE_DIALOG_TEXTS } from "./google-dialog-texts";

const DEFAULT_RETRY_SECONDS = 60;

@Component({
    selector: "zx-link-google-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        EmailNotVerifiedComponent,
        FormField,
        ModalFrameComponent,
        PasswordFieldComponent,
        ResendVerificationComponent,
    ],
    host: {
        class: "block",
        // «Atrás» desde Google restaura la ventana tal cual se dejó, con el botón cargando.
        "(window:pageshow)": "onPageShow($event)",
    },
    template: `
        <zx-modal-frame
            [session]="session"
            [title]="texts.linkTitle"
            [subtitle]="unverified() ? undefined : texts.linkNotice"
            [compactLabels]="true"
            [insetFooter]="true"
        >
            @if (unverified()) {
                <zx-email-not-verified class="zx-content-in" [message]="texts.confirmFirst(email())">
                    <zx-resend-verification />
                </zx-email-not-verified>
            } @else {
                <form
                    [id]="formId"
                    class="[--zx-field-bg:var(--zx-surface)] [&_input]:rounded-md [&_input]:px-gutter-sm flex flex-col gap-gutter-md"
                    novalidate
                    (submit)="onSubmit($event)"
                >
                    <input
                        class="sr-only"
                        type="text"
                        autocomplete="username"
                        tabindex="-1"
                        aria-hidden="true"
                        readonly
                        [value]="email()"
                    />
                    @if (failure(); as message) {
                        <zx-alert class="zx-content-in" variant="error">{{ message }}</zx-alert>
                    }
                    @if (wait.active()) {
                        <zx-alert class="zx-content-in" variant="error" icon="lock_clock">
                            {{ account.tooMany }}
                            <span class="tabular-nums" aria-live="off" data-testid="retry-clock">{{
                                wait.clock()
                            }}</span>.
                        </zx-alert>
                    }
                    <zx-password-field
                        data-autofocus
                        [label]="account.currentPassword"
                        autocomplete="current-password"
                        [formField]="linkForm.currentPassword"
                    />
                </form>
            }
            <div
                zxModalFooter
                class="flex flex-wrap items-center justify-end gap-gutter-sm border-t border-outline-variant pt-gutter-md"
            >
                <button type="button" [class]="secondary" (click)="session.requestClose()">{{ account.cancel }}</button>
                @if (!unverified()) {
                    <button
                        zxButton
                        type="submit"
                        class="rounded-full! px-gutter-lg!"
                        data-testid="submit"
                        [attr.form]="formId"
                        [loading]="linkForm().submitting() || leaving()"
                        [loadingLabel]="texts.linking"
                        [blocked]="wait.active()"
                    >
                        {{ texts.link }}
                    </button>
                }
            </div>
        </zx-modal-frame>
    `,
})
export class LinkGoogleDialogComponent {
    private readonly api = inject(ApiClient);
    private readonly auth = inject(AuthService);
    private readonly store = inject(AuthMethodsStore);
    private readonly navigate = inject(EXTERNAL_NAVIGATION);
    private readonly reload = injectReloadUser();
    protected readonly session = inject<ModalData>(DIALOG_DATA).session;

    protected readonly texts = GOOGLE_DIALOG_TEXTS;
    protected readonly account = ACCOUNT_TEXTS;
    protected readonly secondary = `${buttonClasses("secondary")} rounded-full!`;
    protected readonly formId = "zx-link-google-form";
    protected readonly email = computed(() => this.auth.user()?.email ?? "");
    protected readonly wait = new Countdown(inject(DestroyRef));
    protected readonly failure = signal<string | null>(null);
    protected readonly leaving = signal(false);
    private readonly refused = signal(false);
    protected readonly unverified = computed(() => this.refused() || this.auth.user()?.emailVerified === false);
    private readonly model = signal({ currentPassword: "" });
    protected readonly linkForm = form(this.model, (path) => {
        required(path.currentPassword, { message: ACCOUNT_TEXTS.currentRequired });
    });

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.wait.active() || this.leaving()) {
            return;
        }
        this.failure.set(null);
        const succeeded = await submit(this.linkForm, {
            action: async () => this.link(),
            onInvalid: () => {
                this.focusInvalid();
            },
        });
        if (!succeeded) {
            this.focusInvalid();
        }
    }

    protected onPageShow(event: PageTransitionEvent): void {
        if (event.persisted) {
            this.leaving.set(false);
        }
    }

    private focusInvalid(): void {
        this.linkForm().errorSummary().at(0)?.fieldTree().focusBoundControl();
    }

    private async link() {
        try {
            const { authorizationUrl } = await firstValueFrom(
                this.api.post("/auth/google/link", { body: { currentPassword: this.model().currentPassword } }),
            );
            this.leaving.set(true);
            this.navigate(authorizationUrl);
        } catch (error) {
            return this.handle(toApiError(error));
        }
        return undefined;
    }

    private handle(error: ApiError) {
        const reason = accountRejectionOf(error);
        const password = currentPasswordProblem(reason);
        if (password !== null) {
            const message = reason === "current_password_incorrect" ? GOOGLE_DIALOG_TEXTS.wrongPassword : password;
            return [{ kind: "server", fieldTree: this.linkForm.currentPassword, message }];
        }
        if (reason === "email_not_verified") {
            this.refused.set(true);
            void this.reload().then(
                () => {
                    this.refused.set(false);
                },
                () => undefined,
            );
        } else if (error.status === 409) {
            this.failure.set(GOOGLE_DIALOG_TEXTS.alreadyLinked);
            void this.store.refresh();
        } else if (error.status === 404) {
            this.failure.set(GOOGLE_DIALOG_TEXTS.unavailable);
        } else if (error.status === 429) {
            this.wait.start(error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
        } else if (error.status === 400 && error.details.length > 0) {
            const bound = bindServerErrors(error, this.linkForm, CURRENT_PASSWORD_MESSAGES);
            if (bound.unbound.length > 0) {
                this.failure.set(describeApiError(error));
            }
            return bound.errors;
        } else {
            this.failure.set(describeApiError(error));
            void this.store.refresh();
        }
        return undefined;
    }
}
