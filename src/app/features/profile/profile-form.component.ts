import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    Injector,
    signal,
} from "@angular/core";
import { form, FormField, required, requiredError, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ApiClient, ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { accountRejectionOf } from "@app/shared/account/account-rejection-of";
import { ACCOUNT_TEXTS, PASSWORD_MESSAGES } from "@app/shared/account/account-texts";
import {
    AlertComponent,
    ButtonComponent,
    bindServerErrors,
    PasswordFieldComponent,
    TextFieldComponent,
    ToastService,
} from "@app/shared";
import { Countdown } from "@app/shared/countdown/countdown";
import { firstValueFrom } from "rxjs";
import { PROFILE_FIELDS } from "./field-classes";
import { PROFILE_MESSAGES, PROFILE_TEXTS } from "./profile-texts";

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-profile-form",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, FormField, PasswordFieldComponent, TextFieldComponent],
    host: { class: "block" },
    template: `
        <form [class]="formClasses" novalidate (submit)="onSubmit($event)">
            @if (formError(); as message) {
                <zx-alert variant="error">{{ message }}</zx-alert>
            }
            <zx-text-field [label]="texts.fullName" autocomplete="name" [formField]="profileForm.name" />
            <zx-text-field [label]="texts.email" type="email" autocomplete="email" [formField]="profileForm.email" />
            @if (needsPassword()) {
                <zx-password-field
                    class="zx-content-in"
                    [label]="account.currentPassword"
                    [hint]="account.currentPasswordHint"
                    autocomplete="current-password"
                    [formField]="profileForm.currentPassword"
                />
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
                    [blocked]="!dirty() || wait.active()"
                    [loading]="profileForm().submitting()"
                    [loadingLabel]="texts.saving"
                >
                    {{ texts.save }}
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

    protected readonly texts = PROFILE_TEXTS;
    protected readonly account = ACCOUNT_TEXTS;
    protected readonly wait = new Countdown(inject(DestroyRef));
    protected readonly formClasses = `flex flex-col gap-3.5 sm:gap-gutter-md ${PROFILE_FIELDS}`;
    protected readonly formError = signal<string | null>(null);
    private readonly model = signal({
        name: this.auth.user()?.name ?? "",
        email: this.auth.user()?.email ?? "",
        currentPassword: "",
    });
    // El servidor puede saber que el correo ya se confirmó antes que esta pestaña.
    private readonly requiredByServer = signal(false);
    private readonly newAddress = signal<string | null>(null);
    private readonly emailChanged = computed(
        () => this.model().email.trim().toLowerCase() !== this.auth.user()?.email.toLowerCase(),
    );
    protected readonly needsPassword = computed(
        () => this.emailChanged() && (this.auth.user()?.emailVerified === true || this.requiredByServer()),
    );
    protected readonly sentToNewAddress = computed(
        () => this.newAddress() !== null && this.model().email === this.newAddress(),
    );
    protected readonly profileForm = form(this.model, (path) => {
        validate(path.name, ({ value }) =>
            value().trim() === "" ? requiredError({ message: PROFILE_TEXTS.nameRequired }) : undefined,
        );
        required(path.email, { message: PROFILE_TEXTS.emailRequired });
        validate(path.currentPassword, ({ value }) =>
            value() === "" && this.needsPassword()
                ? requiredError({ message: ACCOUNT_TEXTS.currentRequired })
                : undefined,
        );
    });
    protected readonly dirty = computed(() => {
        const user = this.auth.user();
        const { name, email } = this.model();
        return user !== null && (name !== user.name || email !== user.email);
    });

    hasUnsavedChanges(): boolean {
        return this.dirty();
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (!this.dirty() || this.wait.active()) {
            return;
        }
        this.formError.set(null);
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

    private async attempt() {
        const user = this.auth.user();
        if (!user) {
            return undefined;
        }
        const { name, email, currentPassword } = this.model();
        const body: { name?: string; email?: string; currentPassword?: string } = {};
        if (name !== user.name) {
            body.name = name;
        }
        if (email !== user.email) {
            body.email = email;
        }
        if (this.needsPassword()) {
            body.currentPassword = currentPassword;
        }
        try {
            const updated = await firstValueFrom(
                this.api.patch("/usuarios/{id}", { params: { path: { id: user.id } }, body }),
            );
            this.auth.updateUser(updated);
            this.profileForm().reset({ name: updated.name, email: updated.email, currentPassword: "" });
            this.requiredByServer.set(false);
            this.newAddress.set(updated.email !== user.email && !updated.emailVerified ? updated.email : null);
            this.toasts.show({ variant: "success", message: PROFILE_TEXTS.saved });
        } catch (error) {
            return this.handleError(error, body.currentPassword !== undefined);
        }
        return undefined;
    }

    private handleError(error: unknown, sentPassword: boolean) {
        if (!(error instanceof ApiError)) {
            this.formError.set(describeApiError(error));
            return undefined;
        }
        if (error.status === 409) {
            return [{ kind: "server", fieldTree: this.profileForm.email, message: PROFILE_TEXTS.emailTaken }];
        }
        const reason = accountRejectionOf(error);
        if (reason === "current_password_required" || reason === "current_password_incorrect") {
            this.requiredByServer.set(true);
            const message =
                reason === "current_password_required" ? ACCOUNT_TEXTS.currentRequired : ACCOUNT_TEXTS.currentIncorrect;
            return [{ kind: "server", fieldTree: this.profileForm.currentPassword, message }];
        }
        // Sin contraseña en el cuerpo, un 429 viene de la renovación de sesión y se explica como siempre.
        if (error.status === 429 && sentPassword) {
            this.wait.start(error.retryAfterSeconds ?? 60);
            return undefined;
        }
        if (error.status === 400 && error.details.length > 0) {
            const bound = bindServerErrors(error, this.profileForm, {
                fields: { ...PROFILE_MESSAGES.fields, ...PASSWORD_MESSAGES.fields },
                fieldFallbacks: { ...PROFILE_MESSAGES.fieldFallbacks, ...PASSWORD_MESSAGES.fieldFallbacks },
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
