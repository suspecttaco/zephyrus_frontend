import { DIALOG_DATA } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from "@angular/core";
import { form, FormField, required, submit } from "@angular/forms/signals";
import { ApiClient, ApiError, describeApiError, toApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { AuthMethodsStore } from "@app/core/auth/auth-methods";
import { AlertComponent } from "@app/shared/alert/alert.component";
import { buttonClasses, ButtonComponent } from "@app/shared/button/button.component";
import { Countdown } from "@app/shared/countdown/countdown";
import { PasswordFieldComponent } from "@app/shared/form-field/password-field.component";
import { RevealComponent } from "@app/shared/motion/reveal.component";
import { leaveItem } from "@app/shared/overlay/pane-animation";
import { bindServerErrors } from "@app/shared/form-field/server-errors";
import { ModalFrameComponent } from "@app/shared/modal/modal-frame.component";
import { ErrorStateComponent } from "@app/shared/states/error-state.component";
import { SkeletonComponent } from "@app/shared/states/skeleton.component";
import type { ModalData } from "@app/shared/modal/modal-session";
import { ToastService } from "@app/shared/toast/toast.service";
import { firstValueFrom, timeout, TimeoutError } from "rxjs";
import { accountRejectionOf } from "@app/shared/account/account-rejection-of";
import { ACCOUNT_TEXTS, PASSWORD_MESSAGES } from "@app/shared/account/account-texts";
import { EmailCooldowns } from "@app/shared/account/email-cooldown.service";
import { injectCodeStep, requireCode } from "@app/shared/account/email-code/code-step";
import { EmailCodeFieldComponent } from "@app/shared/account/email-code/email-code-field.component";
import { EmailCodeRequest } from "@app/shared/account/email-code/email-code-request.service";
import { CODE_MESSAGES, CODE_TEXTS, currentPasswordProblem } from "@app/shared/account/email-code/email-code-texts";
import { EmailCodeWaitComponent } from "@app/shared/account/email-code/email-code-wait.component";
import { EmailNotVerifiedComponent } from "@app/shared/account/email-code/email-not-verified.component";
import { EmailSendStatusComponent } from "@app/shared/account/email-send-status.component";
import { requestEmail } from "@app/shared/account/request-email";
import { ResendVerificationComponent } from "@app/shared/account/resend-verification.component";

export const CHANGE_TIMEOUT_MS = 70_000;
const DEFAULT_RETRY_SECONDS = 60;

@Component({
    selector: "zx-change-password-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        EmailCodeFieldComponent,
        EmailCodeWaitComponent,
        EmailNotVerifiedComponent,
        EmailSendStatusComponent,
        ErrorStateComponent,
        FormField,
        ModalFrameComponent,
        PasswordFieldComponent,
        ResendVerificationComponent,
        RevealComponent,
        SkeletonComponent,
    ],
    providers: [EmailCodeRequest],
    host: { class: "block" },
    template: `
        <zx-modal-frame
            [session]="session"
            [title]="creating() ? texts.createTitle : texts.changeTitle"
            [subtitle]="creating() ? texts.createNotice : texts.changeNotice"
        >
            @if (methods()) {
                <form
                    [id]="formId"
                    class="zx-content-in flex flex-col gap-gutter-md"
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
                    @if (step.notVerified()) {
                        <zx-email-not-verified
                            class="zx-content-in"
                            [message]="codeTexts.confirmForPassword(email())"
                            (animate.leave)="leave($event)"
                        >
                            <zx-resend-verification />
                        </zx-email-not-verified>
                    }
                    @if (unavailable()) {
                        <zx-alert class="zx-content-in" variant="error">{{ texts.codeUnavailable }}</zx-alert>
                    }
                    @if (!creating()) {
                        <zx-password-field
                            data-autofocus
                            [label]="texts.currentPassword"
                            autocomplete="current-password"
                            [formField]="passwordForm.currentPassword"
                        />
                    }
                    <zx-password-field
                        [attr.data-autofocus]="creating() ? '' : null"
                        [label]="texts.newPassword"
                        [hint]="texts.passwordHint"
                        autocomplete="new-password"
                        [formField]="passwordForm.newPassword"
                    />
                    @if (code.active()) {
                        <zx-reveal (animate.leave)="leave($event)">
                            <zx-email-code-field
                                [label]="codeTexts.label"
                                [email]="email()"
                                [cooldown]="step.cooldown()"
                                [sent]="code.sent()"
                                [sending]="code.sending()"
                                [error]="code.resendError()"
                                [announcement]="code.announcement()"
                                [formField]="passwordForm.code"
                                (resend)="step.resend()"
                            />
                        </zx-reveal>
                    } @else {
                        <zx-email-code-wait [cooldown]="step.cooldown()" [offer]="true" (opened)="step.show()" />
                    }
                    @if (!creating()) {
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
                    }
                </form>
            } @else if (methodsError()) {
                <zx-error-state [error]="methodsError()" [retryable]="true" (retry)="loadMethods()" />
            } @else {
                <zx-skeleton [rows]="2" [label]="texts.methodsLoading" />
            }
            <div zxModalFooter class="flex flex-wrap items-center justify-end gap-gutter-sm">
                <button type="button" [class]="secondary" (click)="session.requestClose()">{{ texts.cancel }}</button>
                <button
                    zxButton
                    type="submit"
                    data-testid="submit"
                    [attr.form]="formId"
                    [blocked]="blocked() || !methods() || unavailable()"
                    [loading]="passwordForm().submitting()"
                    [loadingLabel]="code.sending() ? codeTexts.sending : texts.saving"
                >
                    {{ code.active() ? (creating() ? texts.createTitle : texts.changeTitle) : codeTexts.continue }}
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
    private readonly store = inject(AuthMethodsStore);
    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly code = inject(EmailCodeRequest);

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly codeTexts = CODE_TEXTS;
    protected readonly leave = leaveItem;
    protected readonly secondary = buttonClasses("secondary");
    protected readonly formId = "zx-change-password-form";
    protected readonly email = computed(() => this.auth.user()?.email ?? "");
    protected readonly cooldown = computed(() => this.cooldowns.get("reset", this.auth.user()?.id ?? null));
    protected readonly wait = new Countdown(inject(DestroyRef));
    protected readonly failure = signal<string | null>(null);
    protected readonly recoveryError = signal<string | null>(null);
    protected readonly requesting = signal(false);
    protected readonly methods = this.store.methods;
    protected readonly methodsError = this.store.error;
    protected readonly creating = computed(() => this.methods()?.hasPassword === false);
    private readonly refused = signal(false);
    protected readonly unavailable = computed(
        () => this.creating() && (this.methods()?.codeRequired === false || this.refused()),
    );
    protected readonly step = injectCodeStep({
        purpose: "password",
        code: () => this.passwordForm.code,
        currentPassword: () => (this.creating() ? null : this.passwordForm.currentPassword),
    });
    protected readonly blocked = computed(() => this.wait.active() || this.step.limited());
    private finished = false;
    private readonly model = signal({ currentPassword: "", newPassword: "", code: "" });
    protected readonly passwordForm = form(this.model, (path) => {
        required(path.currentPassword, { message: ACCOUNT_TEXTS.currentRequired, when: () => !this.creating() });
        required(path.newPassword, { message: ACCOUNT_TEXTS.newRequired });
        requireCode(path.code, this.code);
    });

    constructor() {
        this.loadMethods();
    }

    protected loadMethods(): void {
        void this.store.load();
    }

    hasUnsavedChanges(): boolean {
        const { currentPassword, newPassword, code } = this.model();
        return !this.finished && (currentPassword !== "" || newPassword !== "" || code !== "");
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.blocked() || !this.methods() || this.unavailable()) {
            return;
        }
        this.failure.set(null);
        this.step.restart();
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
        const { currentPassword, newPassword, code } = this.model();
        const current = this.creating() ? {} : { currentPassword };
        const token = this.auth.accessToken() ?? "";
        try {
            await this.auth.replaceSession(() =>
                firstValueFrom(
                    this.api
                        .post("/auth/password", {
                            body: {
                                ...current,
                                newPassword,
                                refreshTransport: "cookie",
                                ...(this.code.active() ? { code } : {}),
                            },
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
        if (!this.code.active()) {
            const current = this.creating() ? null : this.model().currentPassword;
            const outcome = await this.code.advance("password", current);
            if (outcome instanceof ApiError) {
                return this.handle(outcome, false);
            }
            if (outcome === "sent") {
                this.step.show({ sent: true });
            }
            if (outcome !== "not_required") {
                return undefined;
            }
        }
        return this.apply();
    }

    private async apply() {
        const creating = this.creating();
        try {
            await this.change(true);
        } catch (caught) {
            if (caught instanceof TimeoutError) {
                this.failure.set(ACCOUNT_TEXTS.unknownResult);
                return undefined;
            }
            return this.handle(toApiError(caught), true);
        }
        this.finished = true;
        this.code.finish("password");
        this.toasts.show({ variant: "success", message: creating ? ACCOUNT_TEXTS.created : ACCOUNT_TEXTS.changed });
        await this.session.complete();
        // Después de cerrar: antes, la ventana cambiaría de variante a la vista.
        this.store.passwordSaved();
        return undefined;
    }

    private handle(error: ApiError, changing: boolean) {
        const reason = accountRejectionOf(error);
        const password = currentPasswordProblem(reason);
        if (password !== null) {
            // La cuenta ya tenía contraseña (creada en otro dispositivo): aparece su campo.
            if (this.creating()) {
                this.store.passwordSaved();
            }
            return [{ kind: "server", fieldTree: this.passwordForm.currentPassword, message: password }];
        }
        if (reason === "email_not_verified") {
            this.step.refuse();
            return undefined;
        }
        if (reason === "email_code_unavailable") {
            this.refused.set(true);
            return undefined;
        }
        if (reason === "code_required") {
            this.step.show({ demanded: true });
            return undefined;
        }
        if (reason === "code_invalid_or_expired") {
            return [{ kind: "server", fieldTree: this.passwordForm.code, message: CODE_TEXTS.invalid }];
        }
        if (error.status === 429) {
            this.wait.start(error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
            return undefined;
        }
        if (error.status === 400 && error.details.length > 0) {
            const bound = bindServerErrors(error, this.passwordForm, {
                fields: { ...PASSWORD_MESSAGES.fields, ...CODE_MESSAGES.fields },
                fieldFallbacks: { ...PASSWORD_MESSAGES.fieldFallbacks, ...CODE_MESSAGES.fieldFallbacks },
            });
            if (bound.unbound.length > 0) {
                this.failure.set(describeApiError(error));
            }
            return bound.errors;
        }
        const lost = changing && (error.status === 0 || error.status >= 500);
        this.failure.set(lost ? ACCOUNT_TEXTS.unknownResult : describeApiError(error));
        return undefined;
    }
}
