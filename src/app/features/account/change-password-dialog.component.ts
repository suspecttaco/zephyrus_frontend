import { DIALOG_DATA } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from "@angular/core";
import { form, FormField, required, submit } from "@angular/forms/signals";
import { ApiClient, ApiError, describeApiError, toApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { AlertComponent } from "@app/shared/alert/alert.component";
import { buttonClasses, ButtonComponent } from "@app/shared/button/button.component";
import { Countdown } from "@app/shared/countdown/countdown";
import { PasswordFieldComponent } from "@app/shared/form-field/password-field.component";
import { bindServerErrors } from "@app/shared/form-field/server-errors";
import { ModalFrameComponent } from "@app/shared/modal/modal-frame.component";
import type { ModalData } from "@app/shared/modal/modal-session";
import { ToastService } from "@app/shared/toast/toast.service";
import { firstValueFrom, timeout, TimeoutError } from "rxjs";
import { accountRejectionOf } from "@app/shared/account/account-rejection-of";
import { ACCOUNT_TEXTS, PASSWORD_MESSAGES } from "@app/shared/account/account-texts";
import { EmailCooldowns } from "@app/shared/account/email-cooldown.service";
import { EmailSendStatusComponent } from "@app/shared/account/email-send-status.component";
import { requestEmail } from "@app/shared/account/request-email";

export const CHANGE_TIMEOUT_MS = 70_000;
const DEFAULT_RETRY_SECONDS = 60;

@Component({
    selector: "zx-change-password-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        EmailSendStatusComponent,
        FormField,
        ModalFrameComponent,
        PasswordFieldComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="texts.changeTitle" [subtitle]="texts.changeNotice">
            <form [id]="formId" class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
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
                    <zx-alert variant="error">{{ message }}</zx-alert>
                }
                @if (wait.active()) {
                    <zx-alert variant="error" icon="lock_clock">
                        {{ texts.tooMany }}
                        <span class="tabular-nums" aria-live="off" data-testid="retry-clock">{{ wait.clock() }}</span>.
                    </zx-alert>
                }
                <zx-password-field
                    data-autofocus
                    [label]="texts.currentPassword"
                    autocomplete="current-password"
                    [formField]="passwordForm.currentPassword"
                />
                <zx-password-field
                    [label]="texts.newPassword"
                    [hint]="texts.passwordHint"
                    autocomplete="new-password"
                    [formField]="passwordForm.newPassword"
                />
                <div class="flex flex-col gap-gutter-xs">
                    @if (recoveryError(); as message) {
                        <zx-alert variant="error">{{ message }}</zx-alert>
                    }
                    <zx-email-send-status [cooldown]="cooldown()" [sentText]="texts.recoverySent" />
                    <button
                        type="button"
                        class="inline-flex min-h-11 items-center self-start rounded text-left font-label text-label-lg text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:text-on-surface-variant disabled:no-underline"
                        [disabled]="requesting() || cooldown().active()"
                        (click)="recover()"
                    >
                        {{ texts.forgot }}
                    </button>
                </div>
            </form>
            <div zxModalFooter class="flex flex-wrap items-center justify-end gap-gutter-sm">
                <button type="button" [class]="secondary" (click)="session.requestClose()">{{ texts.cancel }}</button>
                <button
                    zxButton
                    type="submit"
                    data-testid="submit"
                    [attr.form]="formId"
                    [blocked]="wait.active()"
                    [loading]="passwordForm().submitting()"
                    [loadingLabel]="texts.saving"
                >
                    {{ texts.changeTitle }}
                </button>
            </div>
        </zx-modal-frame>
    `,
})
export class ChangePasswordDialogComponent {
    private readonly api = inject(ApiClient);
    private readonly auth = inject(AuthService);
    private readonly toasts = inject(ToastService);
    private readonly cooldowns = inject(EmailCooldowns);
    protected readonly session = inject<ModalData>(DIALOG_DATA).session;

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly secondary = buttonClasses("secondary");
    protected readonly formId = "zx-change-password-form";
    protected readonly email = computed(() => this.auth.user()?.email ?? "");
    protected readonly cooldown = computed(() => this.cooldowns.get("reset", this.auth.user()?.id ?? null));
    protected readonly wait = new Countdown(inject(DestroyRef));
    protected readonly failure = signal<string | null>(null);
    protected readonly recoveryError = signal<string | null>(null);
    protected readonly requesting = signal(false);
    private finished = false;
    private readonly model = signal({ currentPassword: "", newPassword: "" });
    protected readonly passwordForm = form(this.model, (path) => {
        required(path.currentPassword, { message: ACCOUNT_TEXTS.currentRequired });
        required(path.newPassword, { message: ACCOUNT_TEXTS.newRequired });
    });

    hasUnsavedChanges(): boolean {
        const { currentPassword, newPassword } = this.model();
        return !this.finished && (currentPassword !== "" || newPassword !== "");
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
                this.focusInvalid();
            },
        });
        if (!succeeded) {
            this.focusInvalid();
        }
    }

    protected async recover(): Promise<void> {
        const cooldown = this.cooldown();
        if (this.requesting() || cooldown.active()) {
            return;
        }
        this.requesting.set(true);
        this.recoveryError.set(null);
        const failure = await requestEmail(cooldown, () =>
            firstValueFrom(this.api.post("/auth/password-recovery", { body: { email: this.email() } })),
        );
        this.recoveryError.set(failure && describeApiError(failure));
        this.requesting.set(false);
    }

    private focusInvalid(): void {
        this.passwordForm().errorSummary().at(0)?.fieldTree().focusBoundControl();
    }

    // La petición lleva su propia cabecera: así un 401 suyo no espera a la sustitución que ella misma ocupa.
    private async change(retry: boolean): Promise<void> {
        const { currentPassword, newPassword } = this.model();
        const token = this.auth.accessToken() ?? "";
        try {
            await this.auth.replaceSession(() =>
                firstValueFrom(
                    this.api
                        .post("/auth/password", {
                            body: { currentPassword, newPassword, refreshTransport: "cookie" },
                            headers: { Authorization: `Bearer ${this.auth.accessToken() ?? token}` },
                        })
                        .pipe(timeout(CHANGE_TIMEOUT_MS)),
                ),
            );
        } catch (error) {
            const expired = error instanceof ApiError && error.status === 401;
            if (retry && expired && (await this.auth.handleUnauthorized(token)).kind === "token") {
                return this.change(false);
            }
            throw error;
        }
    }

    private async attempt() {
        try {
            await this.change(true);
        } catch (caught) {
            if (caught instanceof TimeoutError) {
                this.failure.set(ACCOUNT_TEXTS.unknownResult);
                return undefined;
            }
            return this.handle(toApiError(caught));
        }
        this.finished = true;
        this.toasts.show({ variant: "success", message: ACCOUNT_TEXTS.changed });
        await this.session.complete();
        return undefined;
    }

    private handle(error: ApiError) {
        const reason = accountRejectionOf(error);
        if (reason === "current_password_incorrect" || reason === "current_password_required") {
            const message =
                reason === "current_password_required" ? ACCOUNT_TEXTS.currentRequired : ACCOUNT_TEXTS.currentIncorrect;
            return [{ kind: "server", fieldTree: this.passwordForm.currentPassword, message }];
        }
        if (error.status === 429) {
            this.wait.start(error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
            return undefined;
        }
        if (error.status === 400 && error.details.length > 0) {
            const bound = bindServerErrors(error, this.passwordForm, PASSWORD_MESSAGES);
            if (bound.unbound.length > 0) {
                this.failure.set(describeApiError(error));
            }
            return bound.errors;
        }
        const lost = error.status === 0 || error.status >= 500;
        this.failure.set(lost ? ACCOUNT_TEXTS.unknownResult : describeApiError(error));
        return undefined;
    }
}
