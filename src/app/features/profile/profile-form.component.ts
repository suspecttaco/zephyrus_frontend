import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    inject,
    Injector,
    signal,
    untracked,
} from "@angular/core";
import { form, FormField, required, requiredError, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ApiClient, ApiError, describeApiError, isLimitRejection } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { AuthMethodsStore } from "@app/core/auth/auth-methods";
import { accountRejectionOf } from "@app/shared/account/account-rejection-of";
import { ACCOUNT_TEXTS, PASSWORD_MESSAGES } from "@app/shared/account/account-texts";
import { injectCodeStep, requireCode } from "@app/shared/account/email-code/code-step";
import { EmailCodeFieldComponent } from "@app/shared/account/email-code/email-code-field.component";
import { EmailCodeRequest } from "@app/shared/account/email-code/email-code-request.service";
import { CODE_MESSAGES, CODE_TEXTS, currentPasswordProblem } from "@app/shared/account/email-code/email-code-texts";
import { EmailCodeWaitComponent } from "@app/shared/account/email-code/email-code-wait.component";
import { EmailNotVerifiedComponent } from "@app/shared/account/email-code/email-not-verified.component";
import { RevealComponent } from "@app/shared/motion/reveal.component";
import { leaveItem } from "@app/shared/overlay/pane-animation";
import {
    AlertComponent,
    ButtonComponent,
    bindServerErrors,
    ErrorStateComponent,
    PasswordFieldComponent,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
} from "@app/shared";
import { Countdown } from "@app/shared/countdown/countdown";
import { firstValueFrom } from "rxjs";
import { PROFILE_FIELDS } from "./field-classes";
import { EMAIL_INVALID, PROFILE_MESSAGES, PROFILE_TEXTS } from "./profile-texts";

// La misma regla que aplica el servidor: un correo mal escrito no llega a pedir código.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-profile-form",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        EmailCodeFieldComponent,
        EmailCodeWaitComponent,
        EmailNotVerifiedComponent,
        ErrorStateComponent,
        FormField,
        PasswordFieldComponent,
        RevealComponent,
        SkeletonComponent,
        TextFieldComponent,
    ],
    providers: [EmailCodeRequest],
    host: { class: "block" },
    template: `
        <form [class]="formClasses" novalidate (submit)="onSubmit($event)">
            @if (formError(); as message) {
                <zx-alert variant="error">{{ message }}</zx-alert>
            }
            <zx-text-field [label]="texts.fullName" autocomplete="name" [formField]="profileForm.name" />
            <zx-text-field [label]="texts.email" type="email" autocomplete="email" [formField]="profileForm.email" />
            @if (needsProof() && step.notVerified()) {
                <zx-email-not-verified
                    class="zx-content-in"
                    [message]="codeTexts.confirmForEmail(currentEmail())"
                    (animate.leave)="leave($event)"
                />
            }
            @if (needsProof()) {
                @if (methods()) {
                    @if (unavailable()) {
                        <zx-alert class="zx-content-in" variant="error" (animate.leave)="leave($event)">{{
                            account.codeUnavailable
                        }}</zx-alert>
                    } @else {
                        @if (hasPassword()) {
                            <zx-reveal (animate.leave)="leave($event)">
                                <zx-password-field
                                    [label]="account.currentPassword"
                                    [hint]="account.currentPasswordHint"
                                    autocomplete="current-password"
                                    [formField]="profileForm.currentPassword"
                                />
                            </zx-reveal>
                        }
                        @if (code.active()) {
                            <zx-reveal (animate.leave)="leave($event)">
                                <zx-email-code-field
                                    [label]="codeTexts.label"
                                    [email]="currentEmail()"
                                    [cooldown]="step.cooldown()"
                                    [sent]="code.sent()"
                                    [sending]="code.sending()"
                                    [error]="code.resendError()"
                                    [announcement]="code.announcement()"
                                    [formField]="profileForm.code"
                                    (resend)="step.resend()"
                                />
                            </zx-reveal>
                        } @else {
                            <zx-email-code-wait [cooldown]="step.cooldown()" [offer]="true" (opened)="step.show()" />
                        }
                    }
                } @else if (methodsError()) {
                    <zx-error-state [error]="methodsError()" [retryable]="true" (retry)="loadMethods()" />
                } @else {
                    <zx-skeleton [rows]="1" [label]="account.methodsLoading" />
                }
            }
            @if (wait.active()) {
                <zx-alert variant="error" icon="lock_clock">
                    {{ account.tooMany }}
                    <span class="tabular-nums" aria-live="off" data-testid="retry-clock">{{ wait.clock() }}</span>.
                </zx-alert>
            }
            @if (sentToNewAddress()) {
                <zx-alert variant="info" icon="mail">{{ account.newAddressSent }}</zx-alert>
            }
            <div>
                <button
                    zxButton
                    [bare]="true"
                    class="min-h-11 w-full rounded-lg bg-primary px-gutter-lg font-label text-label-lg text-on-primary hover:opacity-95 sm:w-auto sm:rounded-full"
                    [class.sm:bg-primary-container]="!dirty()"
                    [class.sm:text-on-primary-container]="!dirty()"
                    [class.sm:hover:opacity-90]="!dirty()"
                    type="submit"
                    [blocked]="!dirty() || blocked()"
                    [loading]="profileForm().submitting()"
                    [loadingLabel]="code.sending() ? codeTexts.sending : texts.saving"
                >
                    {{ needsProof() && !code.active() ? codeTexts.continue : texts.save }}
                </button>
            </div>
        </form>
    `,
})
export class ProfileFormComponent {
    private readonly auth = inject(AuthService);
    private readonly api = inject(ApiClient);
    private readonly toasts = inject(ToastService);

    private readonly injector = inject(Injector);
    protected readonly code = inject(EmailCodeRequest);

    protected readonly texts = PROFILE_TEXTS;
    protected readonly account = ACCOUNT_TEXTS;
    protected readonly codeTexts = CODE_TEXTS;
    protected readonly leave = leaveItem;
    protected readonly wait = new Countdown(inject(DestroyRef));
    protected readonly formClasses = `flex flex-col gap-3.5 sm:gap-gutter-md ${PROFILE_FIELDS}`;
    protected readonly formError = signal<string | null>(null);
    private readonly model = signal({
        name: this.auth.user()?.name ?? "",
        email: this.auth.user()?.email ?? "",
        currentPassword: "",
        code: "",
    });
    private readonly newAddress = signal<string | null>(null);
    private readonly emailChanged = computed(
        () => this.model().email.trim().toLowerCase() !== this.auth.user()?.email.toLowerCase(),
    );
    // Cambiar el correo exige probar quién eres: contraseña, si la hay, y código.
    protected readonly needsProof = computed(() => this.emailChanged());
    private readonly store = inject(AuthMethodsStore);
    protected readonly methods = this.store.methods;
    protected readonly methodsError = this.store.error;
    protected readonly hasPassword = computed(() => this.methods()?.hasPassword === true);
    private readonly refused = signal(false);
    protected readonly unavailable = computed(() => {
        const methods = this.methods();
        return methods?.hasPassword === false && (!methods.codeRequired || this.refused());
    });
    protected readonly currentEmail = computed(() => this.auth.user()?.email ?? "");
    protected readonly step = injectCodeStep({
        purpose: "email",
        code: () => this.profileForm.code,
        currentPassword: () => (this.hasPassword() ? this.profileForm.currentPassword : null),
        wanted: () => this.needsProof(),
    });
    protected readonly blocked = computed(
        () =>
            this.wait.active() || (this.needsProof() && (!this.methods() || this.unavailable() || this.step.limited())),
    );
    protected readonly sentToNewAddress = computed(
        () => this.newAddress() !== null && this.model().email === this.newAddress(),
    );
    protected readonly profileForm = form(this.model, (path) => {
        validate(path.name, ({ value }) =>
            value().trim() === "" ? requiredError({ message: PROFILE_TEXTS.nameRequired }) : undefined,
        );
        required(path.email, { message: PROFILE_TEXTS.emailRequired });
        validate(path.email, ({ value }) => {
            const email = value().trim();
            const changed = email.toLowerCase() !== this.auth.user()?.email.toLowerCase();
            return email !== "" && changed && !EMAIL_PATTERN.test(email)
                ? { kind: "email", message: EMAIL_INVALID }
                : undefined;
        });
        validate(path.currentPassword, ({ value }) =>
            value() === "" && this.needsProof() && this.hasPassword()
                ? requiredError({ message: ACCOUNT_TEXTS.currentRequired })
                : undefined,
        );
        requireCode(path.code, this.code);
    });
    protected readonly dirty = computed(() => {
        const user = this.auth.user();
        const { name, email } = this.model();
        return user !== null && (name !== user.name || email !== user.email);
    });

    constructor() {
        this.loadMethods();
        effect(() => {
            if (!this.needsProof()) {
                untracked(() => {
                    this.dropPasswordStep();
                });
            }
        });
    }

    protected loadMethods(): void {
        void this.store.load();
    }

    hasUnsavedChanges(): boolean {
        return this.dirty();
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (!this.dirty() || this.blocked()) {
            return;
        }
        this.formError.set(null);
        this.step.restart();
        const succeeded = await submit(this.profileForm, {
            action: async () => this.attempt(),
            onInvalid: () => {
                focusFirstInvalid(this.profileForm);
            },
        });
        if (!succeeded) {
            // El campo de la contraseña puede no existir todavía cuando lo pide el servidor.
            afterNextRender(
                () => {
                    focusFirstInvalid(this.profileForm);
                },
                { injector: this.injector },
            );
        }
    }

    private dropPasswordStep(): void {
        const { currentPassword, code } = this.model();
        this.step.forget();
        if (currentPassword !== "" || code !== "") {
            this.model.update((value) => ({ ...value, currentPassword: "", code: "" }));
        }
        this.profileForm.currentPassword().reset();
        this.profileForm.code().reset();
    }

    private async attempt() {
        const user = this.auth.user();
        if (!user) {
            return undefined;
        }
        if (this.needsProof() && !this.code.active()) {
            const current = this.hasPassword() ? this.model().currentPassword : null;
            const outcome = await this.code.advance("email", current);
            if (!this.needsProof()) {
                return undefined;
            }
            if (outcome instanceof ApiError) {
                return this.handleError(outcome, false);
            }
            if (outcome === "sent") {
                this.step.show({ sent: true });
            }
            if (outcome !== "not_required") {
                return undefined;
            }
        }
        const { name, email, currentPassword, code } = this.model();
        const body: { name?: string; email?: string; currentPassword?: string; code?: string } = {};
        if (name !== user.name) {
            body.name = name;
        }
        if (email !== user.email) {
            body.email = email;
        }
        const proved = this.needsProof();
        if (proved) {
            if (this.hasPassword()) {
                body.currentPassword = currentPassword;
            }
            if (this.code.active()) {
                body.code = code;
            }
        }
        try {
            const updated = await firstValueFrom(
                this.api.patch("/usuarios/{id}", { params: { path: { id: user.id } }, body }),
            );
            if (proved) {
                this.code.finish("email");
            }
            this.auth.updateUser(updated);
            this.profileForm().reset({ name: updated.name, email: updated.email, currentPassword: "", code: "" });
            this.newAddress.set(updated.email !== user.email && !updated.emailVerified ? updated.email : null);
            this.toasts.show({ variant: "success", message: PROFILE_TEXTS.saved });
        } catch (error) {
            return this.handleError(error, proved);
        }
        return undefined;
    }

    private handleError(error: unknown, sentProof: boolean) {
        if (!(error instanceof ApiError) || isLimitRejection(error)) {
            this.formError.set(describeApiError(error));
            return undefined;
        }
        if (error.status === 409) {
            return [{ kind: "server", fieldTree: this.profileForm.email, message: PROFILE_TEXTS.emailTaken }];
        }
        const reason = accountRejectionOf(error);
        const password = currentPasswordProblem(reason);
        if (password !== null) {
            if (!this.hasPassword()) {
                this.store.passwordSaved();
            }
            return [{ kind: "server", fieldTree: this.profileForm.currentPassword, message: password }];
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
            return [{ kind: "server", fieldTree: this.profileForm.code, message: CODE_TEXTS.invalid }];
        }
        // Sin cambio de correo, un 429 viene de la renovación de sesión y se explica como siempre.
        if (error.status === 429 && sentProof) {
            this.wait.start(error.retryAfterSeconds ?? 60);
            return undefined;
        }
        if (error.status === 400 && error.details.length > 0) {
            const bound = bindServerErrors(error, this.profileForm, {
                fields: { ...PROFILE_MESSAGES.fields, ...PASSWORD_MESSAGES.fields, ...CODE_MESSAGES.fields },
                fieldFallbacks: {
                    ...PROFILE_MESSAGES.fieldFallbacks,
                    ...PASSWORD_MESSAGES.fieldFallbacks,
                    ...CODE_MESSAGES.fieldFallbacks,
                },
            });
            if (bound.unbound.length > 0) {
                this.formError.set(describeApiError(error));
            }
            return bound.errors;
        }
        this.formError.set(describeApiError(error));
        return undefined;
    }
}
