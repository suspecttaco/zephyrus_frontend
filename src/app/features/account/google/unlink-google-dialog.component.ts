import { DIALOG_DATA } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from "@angular/core";
import { form, FormField, required, submit } from "@angular/forms/signals";
import { Router } from "@angular/router";
import { ApiClient, describeApiError, toApiError, type ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { AuthMethodsStore } from "@app/core/auth/auth-methods";
import { accountRejectionOf } from "@app/shared/account/account-rejection-of";
import { ACCOUNT_TEXTS } from "@app/shared/account/account-texts";
import { currentPasswordProblem } from "@app/shared/account/email-code/email-code-texts";
import { AlertComponent } from "@app/shared/alert/alert.component";
import { buttonClasses, ButtonComponent } from "@app/shared/button/button.component";
import { Countdown } from "@app/shared/countdown/countdown";
import { PasswordFieldComponent } from "@app/shared/form-field/password-field.component";
import { bindServerErrors } from "@app/shared/form-field/server-errors";
import { ModalFrameComponent } from "@app/shared/modal/modal-frame.component";
import type { ModalData } from "@app/shared/modal/modal-session";
import { ErrorStateComponent } from "@app/shared/states/error-state.component";
import { SkeletonComponent } from "@app/shared/states/skeleton.component";
import { ToastService } from "@app/shared/toast/toast.service";
import { firstValueFrom } from "rxjs";
import { CURRENT_PASSWORD_MESSAGES, GOOGLE_DIALOG_TEXTS } from "./google-dialog-texts";

const DEFAULT_RETRY_SECONDS = 60;

@Component({
    selector: "zx-unlink-google-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        ErrorStateComponent,
        FormField,
        ModalFrameComponent,
        PasswordFieldComponent,
        SkeletonComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame
            [session]="session"
            [title]="texts.unlinkTitle"
            [subtitle]="subtitle()"
            [compactLabels]="true"
            [insetFooter]="true"
        >
            @if (!methods()) {
                @if (methodsError()) {
                    <zx-error-state [error]="methodsError()" [retryable]="true" (retry)="loadMethods()" />
                } @else {
                    <zx-skeleton [rows]="2" [label]="account.methodsLoading" />
                }
            } @else if (needsPassword()) {
                <zx-alert class="zx-content-in" variant="warning" icon="warning">{{ texts.passwordFirst }}</zx-alert>
            } @else {
                <form
                    [id]="formId"
                    class="zx-content-in [--zx-field-bg:var(--zx-surface)] [&_input]:rounded-md [&_input]:px-gutter-sm flex flex-col gap-gutter-md"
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
                    <div
                        class="flex items-start gap-gutter-xs rounded-lg border border-secondary/30 bg-secondary-container/60 p-gutter-sm text-on-secondary-container"
                        data-testid="open-sessions"
                    >
                        <span class="material-symbols-outlined mt-0.5 shrink-0 text-[18px]" aria-hidden="true"
                            >info</span
                        >
                        <p class="font-label text-label-sm text-pretty">{{ texts.openSessions }}</p>
                    </div>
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
                        [formField]="unlinkForm.currentPassword"
                    />
                </form>
            }
            <div
                zxModalFooter
                class="flex flex-wrap items-center justify-end gap-gutter-sm border-t border-outline-variant pt-gutter-md"
            >
                <button type="button" [class]="secondary" (click)="session.requestClose()">{{ account.cancel }}</button>
                @if (needsPassword()) {
                    <button zxButton type="button" class="rounded-full! px-gutter-lg!" (click)="createPassword()">
                        {{ account.createTitle }}
                    </button>
                } @else {
                    <button
                        zxButton
                        variant="destructive"
                        type="submit"
                        class="rounded-full! px-gutter-lg!"
                        data-testid="submit"
                        [attr.form]="formId"
                        [blocked]="wait.active() || !methods()"
                        [loading]="unlinkForm().submitting()"
                        [loadingLabel]="texts.unlinking"
                    >
                        {{ texts.unlink }}
                    </button>
                }
            </div>
        </zx-modal-frame>
    `,
})
export class UnlinkGoogleDialogComponent {
    private readonly api = inject(ApiClient);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly store = inject(AuthMethodsStore);
    protected readonly session = inject<ModalData>(DIALOG_DATA).session;

    protected readonly texts = GOOGLE_DIALOG_TEXTS;
    protected readonly account = ACCOUNT_TEXTS;
    protected readonly secondary = `${buttonClasses("secondary")} rounded-full!`;
    protected readonly formId = "zx-unlink-google-form";
    protected readonly email = computed(() => this.auth.user()?.email ?? "");
    protected readonly methods = this.store.methods;
    protected readonly methodsError = this.store.error;
    private readonly refused = signal(false);
    protected readonly needsPassword = computed(() => this.refused() || this.methods()?.hasPassword === false);
    protected readonly subtitle = computed(() => {
        const google = this.methods()?.google;
        return google && !this.needsPassword() ? GOOGLE_DIALOG_TEXTS.unlinkNotice(google.email) : undefined;
    });
    protected readonly wait = new Countdown(inject(DestroyRef));
    protected readonly failure = signal<string | null>(null);
    private finished = false;
    private readonly model = signal({ currentPassword: "" });
    protected readonly unlinkForm = form(this.model, (path) => {
        required(path.currentPassword, { message: ACCOUNT_TEXTS.currentRequired });
    });

    constructor() {
        this.loadMethods();
        // Abierta por URL o desvinculado en otro dispositivo: no queda nada que desvincular.
        effect(() => {
            if (this.methods()?.google === null && !this.finished) {
                this.finished = true;
                void this.session.complete();
            }
        });
    }

    protected loadMethods(): void {
        void this.store.load();
    }

    protected async createPassword(): Promise<void> {
        await this.session.complete();
        await this.router.navigate([{ outlets: { modal: ["contrasena"] } }], { queryParamsHandling: "preserve" });
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.wait.active() || !this.methods() || this.needsPassword()) {
            return;
        }
        this.failure.set(null);
        const succeeded = await submit(this.unlinkForm, {
            action: async () => this.unlink(),
            onInvalid: () => {
                this.focusInvalid();
            },
        });
        if (!succeeded) {
            this.focusInvalid();
        }
    }

    private focusInvalid(): void {
        this.unlinkForm().errorSummary().at(0)?.fieldTree().focusBoundControl();
    }

    private async unlink() {
        try {
            await firstValueFrom(
                this.api.post("/auth/google/unlink", { body: { currentPassword: this.model().currentPassword } }),
            );
        } catch (error) {
            return this.handle(toApiError(error));
        }
        this.finished = true;
        this.toasts.show({ variant: "success", message: GOOGLE_DIALOG_TEXTS.unlinked });
        await this.session.complete();
        // Después de cerrar: antes, la ventana cambiaría a la vista.
        this.store.googleUnlinked();
        return undefined;
    }

    private handle(error: ApiError) {
        const reason = accountRejectionOf(error);
        const password = currentPasswordProblem(reason);
        if (password !== null) {
            const message = reason === "current_password_incorrect" ? GOOGLE_DIALOG_TEXTS.wrongPassword : password;
            return [{ kind: "server", fieldTree: this.unlinkForm.currentPassword, message }];
        }
        if (reason === "password_required_to_unlink") {
            this.refused.set(true);
            void this.store.refresh();
        } else if (error.status === 429) {
            this.wait.start(error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
        } else if (error.status === 400 && error.details.length > 0) {
            const bound = bindServerErrors(error, this.unlinkForm, CURRENT_PASSWORD_MESSAGES);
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
