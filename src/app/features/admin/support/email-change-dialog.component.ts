import { DIALOG_DATA, Dialog, DialogRef } from "@angular/cdk/dialog";
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    Injectable,
    computed,
    inject,
    linkedSignal,
    signal,
} from "@angular/core";
import { FormField, email, form, required, submit, validate, type FieldTree } from "@angular/forms/signals";
import { Router } from "@angular/router";
import type { EmailChangeBody } from "@app/core/account-support/support-api.service";
import {
    normalizeReason,
    reasonProblem,
    type SupportAccount,
    type SupportRequest,
} from "@app/core/account-support/support-model";
import { describeApiError, type ApiError } from "@app/core/api";
import type { WriteOutcome } from "@app/core/api/write-outcome";
import { AuthMethodsStore } from "@app/core/auth/auth-methods";
import {
    AlertComponent,
    ButtonComponent,
    CheckboxComponent,
    PasswordFieldComponent,
    TextFieldComponent,
    TextareaFieldComponent,
    bindServerErrors,
    leaveItem,
} from "@app/shared";
import { accountRejectionOf } from "@app/shared/account/account-rejection-of";
import { RevealComponent } from "@app/shared/motion/reveal.component";
import { filter } from "rxjs";
import { exitDialog, openAdminDialog } from "../admin-dialog";
import { ADMIN_TEXTS } from "../admin-texts";
import { SupportThrottle, isLostResult, type SupportDialogResult } from "./support-dialog";

export interface EmailChangeDialogData {
    account: SupportAccount;
    submit: (body: EmailChangeBody) => Promise<WriteOutcome<SupportRequest>>;
    reload: () => void;
    reloading: () => boolean;
    reread: () => Promise<SupportAccount | null>;
}

const TITLE_ID = "zx-email-change-dialog-title";

@Component({
    selector: "zx-email-change-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CheckboxComponent,
        FormField,
        PasswordFieldComponent,
        RevealComponent,
        TextFieldComponent,
        TextareaFieldComponent,
    ],
    host: {
        class: "block max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-y-auto bg-surface border border-outline-variant rounded-lg p-gutter-lg shadow-lg",
        "[class.zx-surface-in]": "!closing()",
        "[class.zx-surface-out]": "closing()",
    },
    template: `
        <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
            <h2 [id]="titleId" class="m-0 font-title text-title-lg text-on-surface">{{ texts.emailTitle }}</h2>
            <p class="m-0 text-body-md text-pretty text-on-surface-variant" data-testid="email-change-notice">
                {{ texts.emailNotice }}
            </p>
            <zx-text-field
                data-autofocus
                type="email"
                autocomplete="off"
                [label]="texts.newEmail"
                [formField]="changeForm.newEmail"
            />
            <zx-textarea-field [label]="texts.reason" [rows]="4" [hint]="hint()" [formField]="changeForm.reason" />
            <zx-checkbox [label]="texts.identity" [checked]="verified()" (checkedChange)="verified.set($event)" />
            @if (needsPassword()) {
                <zx-reveal (animate.leave)="leave($event)">
                    <zx-password-field
                        autocomplete="current-password"
                        [label]="texts.currentPassword"
                        [formField]="changeForm.currentPassword"
                    />
                </zx-reveal>
            }
            <div class="grid gap-gutter-sm empty:hidden" aria-live="polite">
                @if (failure(); as message) {
                    <zx-alert class="zx-content-in" variant="error" (animate.leave)="leave($event)">{{
                        message
                    }}</zx-alert>
                }
                @if (throttle.message(); as message) {
                    <zx-alert class="zx-content-in" variant="error" icon="lock_clock" (animate.leave)="leave($event)">{{
                        message
                    }}</zx-alert>
                }
            </div>
            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                <button
                    zxButton
                    type="button"
                    variant="secondary"
                    [blocked]="changeForm().submitting()"
                    (click)="dismiss()"
                >
                    {{ cancel }}
                </button>
                <button
                    zxButton
                    type="submit"
                    data-testid="support-submit"
                    [blocked]="!ready()"
                    [loading]="changeForm().submitting()"
                    [loadingLabel]="working"
                >
                    {{ texts.emailSubmit }}
                </button>
            </div>
        </form>
    `,
})
export class EmailChangeDialogComponent {
    private readonly ref = inject<DialogRef<SupportDialogResult, EmailChangeDialogComponent>>(DialogRef);
    private readonly methods = inject(AuthMethodsStore);
    protected readonly data = inject<EmailChangeDialogData>(DIALOG_DATA);

    protected readonly texts = ADMIN_TEXTS.supportDialog;
    protected readonly cancel = ADMIN_TEXTS.cancel;
    protected readonly working = ADMIN_TEXTS.working;
    protected readonly titleId = TITLE_ID;
    protected readonly leave = leaveItem;
    protected readonly closing = signal(false);
    protected readonly verified = signal(false);
    protected readonly failure = signal<string | null>(null);
    protected readonly throttle = new SupportThrottle(inject(DestroyRef));
    private readonly serverAsked = signal(false);
    protected readonly needsPassword = computed(
        () => this.serverAsked() || this.methods.methods()?.hasPassword === true,
    );

    private readonly model = signal({ newEmail: "", reason: "", currentPassword: "" });
    // Un error del servidor se muestra bajo su campo hasta que la persona lo cambia.
    private readonly rejected = linkedSignal<string, string | null>({
        source: () => this.model().newEmail,
        computation: () => null,
    });
    private readonly wrongPassword = linkedSignal<string, boolean>({
        source: () => this.model().currentPassword,
        computation: () => false,
    });
    protected readonly changeForm = form(this.model, (path) => {
        required(path.newEmail, { message: ADMIN_TEXTS.supportDialog.newEmailRequired });
        email(path.newEmail, { message: ADMIN_TEXTS.supportDialog.newEmailInvalid });
        validate(path.newEmail, () => {
            const message = this.rejected();
            return message === null ? undefined : { kind: "rejected", message };
        });
        validate(path.reason, ({ value }) => {
            const problem = reasonProblem(value());
            return problem === null ? undefined : { kind: "reason", message: problem };
        });
        required(path.currentPassword, {
            message: ADMIN_TEXTS.supportDialog.currentRequired,
            when: () => this.needsPassword() && !this.wrongPassword(),
        });
        validate(path.currentPassword, () =>
            this.wrongPassword()
                ? { kind: "rejected", message: ADMIN_TEXTS.supportDialog.currentIncorrect }
                : undefined,
        );
    });
    protected readonly hint = computed(() => this.texts.reasonHint(normalizeReason(this.model().reason).length));
    protected readonly ready = computed(
        () =>
            reasonProblem(this.model().reason) === null &&
            this.verified() &&
            !this.throttle.blocked() &&
            !this.data.reloading(),
    );

    constructor() {
        void this.methods.load();
        this.ref.backdropClick.subscribe(() => {
            this.dismiss();
        });
        this.ref.keydownEvents.pipe(filter((event) => event.key === "Escape")).subscribe((event) => {
            event.preventDefault();
            this.dismiss();
        });
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (!this.ready() || this.changeForm().submitting()) {
            return;
        }
        this.failure.set(null);
        this.throttle.clearNotice();
        const sent = await submit(this.changeForm, {
            action: async () => this.send(),
            onInvalid: () => {
                this.focusInvalid();
            },
        });
        if (!sent) {
            this.focusInvalid();
        }
    }

    // Cerrar en pleno envío dejaría a la ficha sin saber el resultado: sin aviso ni recarga.
    protected dismiss(): void {
        if (!this.changeForm().submitting()) {
            void this.finish();
        }
    }

    private finish(result?: SupportDialogResult): Promise<void> {
        return exitDialog(this.ref, this.closing, result);
    }

    private focusInvalid(): void {
        this.changeForm().errorSummary().at(0)?.fieldTree().focusBoundControl();
    }

    private async send() {
        const { newEmail, currentPassword } = this.model();
        const outcome = await this.data.submit({
            newEmail: newEmail.trim(),
            reason: normalizeReason(this.model().reason),
            identityVerified: true,
            ...(this.needsPassword() ? { currentPassword } : {}),
        });
        switch (outcome.kind) {
            case "ok":
                await this.finish({ kind: "sent", request: outcome.value });
                return undefined;
            case "forbidden":
            case "missing":
                await this.finish({ kind: outcome.kind });
                return undefined;
            case "conflict":
                await this.conflict();
                return undefined;
            case "throttled":
                this.throttle.apply(outcome.error);
                return undefined;
            case "validation": {
                const bound = bindServerErrors(outcome.error, this.changeForm);
                if (bound.unbound.length > 0 || bound.errors.length === 0) {
                    this.failure.set(describeApiError(outcome.error));
                }
                return bound.errors;
            }
            case "unprocessable":
                this.unprocessable(outcome.error);
                return undefined;
            default:
                if (isLostResult(outcome)) {
                    this.failure.set(this.texts.unknownResult);
                    this.data.reload();
                } else {
                    this.failure.set(describeApiError("error" in outcome ? outcome.error : null));
                }
                return undefined;
        }
    }

    // El 409 no dice cuál de las dos cosas pasó: lo dice la ficha al volver a leerla.
    private async conflict(): Promise<void> {
        const account = await this.data.reread();
        if (account?.openRequest) {
            await this.finish({ kind: "open" });
            return;
        }
        this.rejected.set(this.texts.emailTaken);
        this.showError(this.changeForm.newEmail);
    }

    private unprocessable(error: ApiError): void {
        switch (accountRejectionOf(error)) {
            case "mail_disabled":
                this.failure.set(ADMIN_TEXTS.supportAccount.mailDisabled);
                this.data.reload();
                break;
            case "email_unchanged":
                this.rejected.set(this.texts.emailUnchanged);
                this.showError(this.changeForm.newEmail);
                break;
            case "current_password_required":
                this.serverAsked.set(true);
                this.showError(this.changeForm.currentPassword);
                break;
            case "current_password_incorrect":
                this.serverAsked.set(true);
                this.model.update((value) => ({ ...value, currentPassword: "" }));
                this.wrongPassword.set(true);
                this.showError(this.changeForm.currentPassword);
                break;
            default:
                this.failure.set(describeApiError(error));
        }
    }

    private showError(field: FieldTree<string>): void {
        field().markAsTouched();
        // El campo puede estar apareciendo en este mismo ciclo.
        setTimeout(() => {
            field().focusBoundControl();
        });
    }
}

@Injectable({ providedIn: "root" })
export class EmailChangeDialogService {
    private readonly dialog = inject(Dialog);
    private readonly router = inject(Router);

    open(data: EmailChangeDialogData): Promise<SupportDialogResult> {
        return openAdminDialog<SupportDialogResult, EmailChangeDialogComponent>(
            this.dialog,
            this.router,
            EmailChangeDialogComponent,
            data,
            { labelledBy: TITLE_ID, autoFocus: "[data-autofocus] input" },
        );
    }
}
