import { DOCUMENT } from "@angular/common";
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    ElementRef,
    inject,
    Injector,
    input,
    signal,
    viewChild,
} from "@angular/core";
import { disabled, form, FormField, required, submit } from "@angular/forms/signals";
import { Router } from "@angular/router";
import { ApiClient, ApiError, describeApiError, toApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { AuthMethodsStore, type AuthMethods } from "@app/core/auth/auth-methods";
import { accountRejectionOf } from "@app/shared/account/account-rejection-of";
import { ACCOUNT_TEXTS, PASSWORD_MESSAGES } from "@app/shared/account/account-texts";
import { injectCodeStep, requireCode } from "@app/shared/account/email-code/code-step";
import { EmailCodeFieldComponent } from "@app/shared/account/email-code/email-code-field.component";
import { EmailCodeRequest } from "@app/shared/account/email-code/email-code-request.service";
import { CODE_MESSAGES, CODE_TEXTS, currentPasswordProblem } from "@app/shared/account/email-code/email-code-texts";
import { EmailCodeWaitComponent } from "@app/shared/account/email-code/email-code-wait.component";
import { EmailNotVerifiedComponent } from "@app/shared/account/email-code/email-not-verified.component";
import { ResendVerificationComponent } from "@app/shared/account/resend-verification.component";
import { AlertComponent } from "@app/shared/alert/alert.component";
import { ButtonComponent } from "@app/shared/button/button.component";
import { Countdown } from "@app/shared/countdown/countdown";
import { ConfirmDialogService } from "@app/shared/dialog/confirm-dialog.service";
import { PasswordFieldComponent } from "@app/shared/form-field/password-field.component";
import { RevealComponent } from "@app/shared/motion/reveal.component";
import { bindServerErrors } from "@app/shared/form-field/server-errors";
import { leaveItem } from "@app/shared/overlay/pane-animation";
import { firstValueFrom, timeout, TimeoutError } from "rxjs";
import { clearUserStorage } from "./clear-user-storage";
import { DELETE_ACCOUNT_TEXTS } from "./delete-account-texts";

export const DELETE_TIMEOUT_MS = 70_000;
const DEFAULT_RETRY_SECONDS = 60;

@Component({
    selector: "zx-delete-account-form",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        EmailCodeFieldComponent,
        EmailCodeWaitComponent,
        EmailNotVerifiedComponent,
        FormField,
        PasswordFieldComponent,
        ResendVerificationComponent,
        RevealComponent,
    ],
    providers: [EmailCodeRequest],
    host: { class: "block" },
    template: `
        <section
            class="zx-content-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-5 sm:p-gutter-lg"
            aria-labelledby="delete-confirm-title"
        >
            <h2 id="delete-confirm-title" class="font-title text-title-md text-on-surface">{{ texts.confirmTitle }}</h2>
            @if (unverified()) {
                <zx-email-not-verified class="zx-content-in" [message]="texts.confirmEmail(email())">
                    <zx-resend-verification />
                </zx-email-not-verified>
            } @else {
                <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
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
                            {{ account.tooMany }}
                            <span class="tabular-nums" aria-live="off" data-testid="retry-clock">{{
                                wait.clock()
                            }}</span>.
                        </zx-alert>
                    }
                    @if (unavailable()) {
                        <zx-alert class="zx-content-in" variant="error">{{ account.codeUnavailable }}</zx-alert>
                    }
                    @if (methods().hasPassword) {
                        <zx-reveal>
                            <zx-password-field
                                [label]="account.currentPassword"
                                autocomplete="current-password"
                                [formField]="deleteForm.currentPassword"
                            />
                        </zx-reveal>
                    }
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
                                [formField]="deleteForm.code"
                                (resend)="step.resend()"
                            />
                        </zx-reveal>
                    } @else if (needsCode() && !unavailable()) {
                        <zx-email-code-wait [cooldown]="step.cooldown()" [offer]="true" (opened)="step.show()" />
                    }
                    <button
                        #submitButton
                        zxButton
                        type="submit"
                        class="w-full sm:w-auto sm:self-start"
                        data-testid="delete-submit"
                        [variant]="asking() ? 'primary' : 'destructive'"
                        [blocked]="blocked() || unavailable()"
                        [loading]="deleting() || code.sending()"
                        [loadingLabel]="deleting() ? texts.deleting : codeTexts.sending"
                    >
                        {{ asking() ? codeTexts.continue : texts.submit }}
                    </button>
                </form>
            }
        </section>
    `,
})
export class DeleteAccountFormComponent {
    private readonly api = inject(ApiClient);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly view = inject(DOCUMENT).defaultView;
    private readonly injector = inject(Injector);
    private readonly submitButton = viewChild<string, ElementRef<HTMLButtonElement>>("submitButton", {
        read: ElementRef,
    });
    protected readonly code = inject(EmailCodeRequest);
    private readonly store = inject(AuthMethodsStore);

    readonly codeRequired = input.required<boolean>();
    readonly methods = input.required<AuthMethods>();
    // Vuelve a consultar y responde si ahora hay algo que bloquea.
    readonly recheck = input.required<() => Promise<boolean>>();

    protected readonly texts = DELETE_ACCOUNT_TEXTS;
    protected readonly account = ACCOUNT_TEXTS;
    protected readonly codeTexts = CODE_TEXTS;
    protected readonly leave = leaveItem;
    protected readonly email = computed(() => this.auth.user()?.email ?? "");
    protected readonly wait = new Countdown(inject(DestroyRef));
    protected readonly failure = signal<string | null>(null);
    protected readonly deleting = signal(false);
    private readonly skipped = signal(false);
    private readonly refusedByServer = signal(false);
    protected readonly needsCode = computed(() => this.codeRequired() && !this.skipped());
    protected readonly asking = computed(() => this.needsCode() && !this.code.active());
    protected readonly step = injectCodeStep({
        purpose: "delete_account",
        code: () => this.deleteForm.code,
        currentPassword: () => (this.methods().hasPassword ? this.deleteForm.currentPassword : null),
    });
    private readonly codeRefused = signal(false);
    protected readonly unavailable = computed(
        () => !this.methods().hasPassword && (!this.methods().codeRequired || this.codeRefused()),
    );
    protected readonly unverified = computed(
        () => (this.codeRequired() || this.refusedByServer()) && this.step.notVerified(),
    );
    protected readonly blocked = computed(() => this.wait.active() || this.step.limited());
    private busy = false;
    private readonly model = signal({ currentPassword: "", code: "" });
    protected readonly deleteForm = form(this.model, (path) => {
        required(path.currentPassword, {
            message: ACCOUNT_TEXTS.currentRequired,
            when: () => this.methods().hasPassword,
        });
        requireCode(path.code, this.code);
        disabled(path.currentPassword, { when: () => this.deleting() });
        disabled(path.code, { when: () => this.deleting() });
    });

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.busy || this.blocked() || this.unavailable()) {
            return;
        }
        this.busy = true;
        try {
            this.failure.set(null);
            this.step.restart();
            if (await this.prepare()) {
                await this.confirmAndDelete();
            }
        } finally {
            this.busy = false;
        }
    }

    // Valida y, si hace falta, pide el código: solo con todo listo se pasa al diálogo.
    private async prepare(): Promise<boolean> {
        let ready = false;
        const valid = await submit(this.deleteForm, {
            action: async () => {
                if (this.asking()) {
                    const current = this.methods().hasPassword ? this.model().currentPassword : null;
                    const outcome = await this.code.advance("delete_account", current);
                    if (outcome instanceof ApiError) {
                        return this.handle(outcome, false);
                    }
                    if (outcome === "sent") {
                        this.step.show({ sent: true });
                    }
                    if (outcome !== "not_required") {
                        return undefined;
                    }
                    this.skipped.set(true);
                }
                ready = true;
                return undefined;
            },
            onInvalid: () => {
                this.focusInvalid();
            },
        });
        if (!valid) {
            this.focusInvalid();
        }
        return valid && ready;
    }

    private async confirmAndDelete(): Promise<void> {
        const accepted = await this.confirm.confirm({
            title: DELETE_ACCOUNT_TEXTS.dialogTitle,
            message: DELETE_ACCOUNT_TEXTS.dialogMessage,
            confirmLabel: DELETE_ACCOUNT_TEXTS.submit,
            destructive: true,
            icon: "delete_forever",
        });
        if (!accepted) {
            this.submitButton()?.nativeElement.focus();
            return;
        }
        const deleted = await submit(this.deleteForm, { action: () => this.erase() });
        if (!deleted) {
            this.focusInvalid();
        }
    }

    private async erase() {
        const userId = this.auth.user()?.id ?? null;
        this.deleting.set(true);
        try {
            await this.send(true);
        } catch (caught) {
            this.deleting.set(false);
            if (caught instanceof TimeoutError) {
                this.failure.set(DELETE_ACCOUNT_TEXTS.unknownResult);
                return undefined;
            }
            return this.handle(toApiError(caught), true);
        }
        this.code.finish("delete_account");
        clearUserStorage(this.view, userId);
        await this.router.navigate([{ outlets: { primary: ["acceso", "cuenta-eliminada"], modal: null } }], {
            replaceUrl: true,
        });
        return undefined;
    }

    // La petición lleva su propia cabecera: así un 401 suyo no espera a la retención que ella misma ocupa.
    private async send(retry: boolean): Promise<void> {
        const { currentPassword, code } = this.model();
        const body = {
            ...(this.methods().hasPassword ? { currentPassword } : {}),
            ...(this.code.active() ? { code } : {}),
        };
        const token = this.auth.accessToken() ?? "";
        try {
            await this.auth.closeDeletedAccount(() =>
                firstValueFrom(
                    this.api
                        .post("/auth/account-deletion", {
                            body,
                            headers: { Authorization: `Bearer ${this.auth.accessToken() ?? token}` },
                        })
                        .pipe(timeout(DELETE_TIMEOUT_MS)),
                ),
            );
        } catch (error) {
            const expired = error instanceof ApiError && error.status === 401;
            if (retry && expired && (await this.auth.handleUnauthorized(token)).kind === "token") {
                return this.send(false);
            }
            throw error;
        }
    }

    private focusInvalid(): void {
        // Tras el envío los campos siguen deshabilitados en el DOM hasta que se pinta.
        afterNextRender(
            () => {
                this.deleteForm().errorSummary().at(0)?.fieldTree().focusBoundControl();
            },
            { injector: this.injector },
        );
    }

    private async handle(error: ApiError, deleting: boolean) {
        const reason = accountRejectionOf(error);
        const password = currentPasswordProblem(reason);
        if (password !== null) {
            // La contraseña se creó en otro dispositivo: sin releer los métodos no hay campo donde mostrarlo.
            if (!this.methods().hasPassword) {
                this.store.passwordSaved();
            }
            return [{ kind: "server", fieldTree: this.deleteForm.currentPassword, message: password }];
        }
        if (reason === "email_not_verified") {
            this.refusedByServer.set(true);
            this.step.refuse();
            return undefined;
        }
        if (reason === "email_code_unavailable") {
            this.codeRefused.set(true);
            return undefined;
        }
        if (reason === "code_required") {
            this.skipped.set(false);
            this.step.show({ demanded: true });
            return undefined;
        }
        if (reason === "code_invalid_or_expired") {
            return [{ kind: "server", fieldTree: this.deleteForm.code, message: CODE_TEXTS.invalid }];
        }
        if (error.status === 409) {
            if (!(await this.recheck()())) {
                this.failure.set(DELETE_ACCOUNT_TEXTS.notDeleted);
            }
            return undefined;
        }
        if (error.status === 429) {
            this.wait.start(error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
            return undefined;
        }
        if (error.status === 400 && error.details.length > 0) {
            const bound = bindServerErrors(error, this.deleteForm, {
                fields: { ...PASSWORD_MESSAGES.fields, ...CODE_MESSAGES.fields },
                fieldFallbacks: { ...PASSWORD_MESSAGES.fieldFallbacks, ...CODE_MESSAGES.fieldFallbacks },
            });
            if (bound.unbound.length > 0) {
                this.failure.set(describeApiError(error));
            }
            return bound.errors;
        }
        // Sin respuesta, o con la de un intermediario, no se sabe si el servidor llegó a borrar.
        const lost = deleting && (error.status === 0 || (error.status >= 500 && ![500, 503].includes(error.status)));
        this.failure.set(lost ? DELETE_ACCOUNT_TEXTS.unknownResult : describeApiError(error));
        return undefined;
    }
}
