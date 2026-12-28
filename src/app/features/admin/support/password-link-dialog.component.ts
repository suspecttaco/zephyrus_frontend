import { DIALOG_DATA, Dialog, DialogRef } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, DestroyRef, Injectable, computed, inject, signal } from "@angular/core";
import { FormField, form, submit, validate } from "@angular/forms/signals";
import { Router } from "@angular/router";
import {
    normalizeReason,
    reasonProblem,
    type SupportAccount,
    type SupportRequest,
} from "@app/core/account-support/support-model";
import type { PasswordLinkBody } from "@app/core/account-support/support-api.service";
import { describeApiError } from "@app/core/api";
import type { WriteOutcome } from "@app/core/api/write-outcome";
import {
    AlertComponent,
    ButtonComponent,
    CheckboxComponent,
    TextareaFieldComponent,
    bindServerErrors,
    leaveItem,
} from "@app/shared";
import { accountRejectionOf } from "@app/shared/account/account-rejection-of";
import { filter } from "rxjs";
import { exitDialog, openAdminDialog } from "../admin-dialog";
import { ADMIN_TEXTS } from "../admin-texts";
import { SupportThrottle, isLostResult, type SupportDialogResult } from "./support-dialog";

export interface PasswordLinkDialogData {
    account: SupportAccount;
    submit: (body: PasswordLinkBody) => Promise<WriteOutcome<SupportRequest>>;
    reload: () => void;
    reloading: () => boolean;
}

const TITLE_ID = "zx-password-link-dialog-title";

@Component({
    selector: "zx-password-link-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, CheckboxComponent, FormField, TextareaFieldComponent],
    host: {
        class: "block max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-y-auto bg-surface border border-outline-variant rounded-lg p-gutter-lg shadow-lg",
        "[class.zx-surface-in]": "!closing()",
        "[class.zx-surface-out]": "closing()",
    },
    template: `
        <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
            <h2 [id]="titleId" class="m-0 font-title text-title-lg text-on-surface">{{ texts.linkTitle }}</h2>
            <p class="m-0 text-body-md text-on-surface-variant [overflow-wrap:anywhere]">
                {{ texts.linkNotice(data.account.email) }}
            </p>
            <zx-textarea-field
                data-autofocus
                [label]="texts.reason"
                [rows]="4"
                [hint]="hint()"
                [formField]="linkForm.reason"
            />
            <zx-checkbox [label]="texts.identity" [checked]="verified()" (checkedChange)="verified.set($event)" />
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
                    [blocked]="linkForm().submitting()"
                    (click)="dismiss()"
                >
                    {{ cancel }}
                </button>
                <button
                    zxButton
                    type="submit"
                    data-testid="support-submit"
                    [blocked]="!ready()"
                    [loading]="linkForm().submitting()"
                    [loadingLabel]="working"
                >
                    {{ texts.linkSubmit }}
                </button>
            </div>
        </form>
    `,
})
export class PasswordLinkDialogComponent {
    private readonly ref = inject<DialogRef<SupportDialogResult, PasswordLinkDialogComponent>>(DialogRef);
    protected readonly data = inject<PasswordLinkDialogData>(DIALOG_DATA);

    protected readonly texts = ADMIN_TEXTS.supportDialog;
    protected readonly cancel = ADMIN_TEXTS.cancel;
    protected readonly working = ADMIN_TEXTS.working;
    protected readonly titleId = TITLE_ID;
    protected readonly leave = leaveItem;
    protected readonly closing = signal(false);
    protected readonly verified = signal(false);
    protected readonly failure = signal<string | null>(null);
    protected readonly throttle = new SupportThrottle(inject(DestroyRef));

    private readonly model = signal({ reason: "" });
    protected readonly linkForm = form(this.model, (path) => {
        validate(path.reason, ({ value }) => {
            const problem = reasonProblem(value());
            return problem === null ? undefined : { kind: "reason", message: problem };
        });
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
        if (!this.ready() || this.linkForm().submitting()) {
            return;
        }
        this.failure.set(null);
        this.throttle.clearNotice();
        await submit(this.linkForm, { action: async () => this.send() });
    }

    // Cerrar en pleno envío dejaría a la ficha sin saber el resultado: sin aviso ni recarga.
    protected dismiss(): void {
        if (!this.linkForm().submitting()) {
            void this.finish();
        }
    }

    private finish(result?: SupportDialogResult): Promise<void> {
        return exitDialog(this.ref, this.closing, result);
    }

    private async send() {
        const outcome = await this.data.submit({
            reason: normalizeReason(this.model().reason),
            identityVerified: true,
        });
        switch (outcome.kind) {
            case "ok":
                await this.finish({ kind: "sent", request: outcome.value });
                return undefined;
            case "forbidden":
            case "missing":
                await this.finish({ kind: outcome.kind });
                return undefined;
            case "throttled":
                this.throttle.apply(outcome.error);
                return undefined;
            case "validation": {
                const bound = bindServerErrors(outcome.error, this.linkForm);
                if (bound.unbound.length > 0 || bound.errors.length === 0) {
                    this.failure.set(describeApiError(outcome.error));
                }
                return bound.errors;
            }
            case "unprocessable":
                if (accountRejectionOf(outcome.error) === "mail_disabled") {
                    this.failure.set(ADMIN_TEXTS.supportAccount.mailDisabled);
                    this.data.reload();
                } else {
                    this.failure.set(describeApiError(outcome.error));
                }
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
}

@Injectable({ providedIn: "root" })
export class PasswordLinkDialogService {
    private readonly dialog = inject(Dialog);
    private readonly router = inject(Router);

    open(data: PasswordLinkDialogData): Promise<SupportDialogResult> {
        return openAdminDialog<SupportDialogResult, PasswordLinkDialogComponent>(
            this.dialog,
            this.router,
            PasswordLinkDialogComponent,
            data,
            { labelledBy: TITLE_ID, autoFocus: "[data-autofocus] textarea" },
        );
    }
}
