import { DIALOG_DATA } from "@angular/cdk/dialog";
import { DOCUMENT } from "@angular/common";
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from "@angular/core";
import { form, FormField, submit, validate } from "@angular/forms/signals";
import { Router } from "@angular/router";
import { describeApiError, toApiError, type ApiError, isLimitRejection } from "@app/core/api";
import { APP_VERSION } from "@app/core/app-version";
import {
    FEEDBACK_TYPE_LABELS,
    FeedbackApi,
    MESSAGE_MAX_LENGTH,
    messageProblem,
    normalizeMessage,
    pagePath,
    screenSize,
    type FeedbackType,
} from "@app/core/feedback";
import { AlertComponent } from "@app/shared/alert/alert.component";
import { buttonClasses, ButtonComponent } from "@app/shared/button/button.component";
import { Countdown } from "@app/shared/countdown/countdown";
import { bindServerErrors } from "@app/shared/form-field/server-errors";
import { TextareaFieldComponent } from "@app/shared/form-field/textarea-field.component";
import { ModalFrameComponent } from "@app/shared/modal/modal-frame.component";
import type { ModalData } from "@app/shared/modal/modal-session";
import { leaveItem } from "@app/shared/overlay/pane-animation";
import { SegmentedControlComponent } from "@app/shared/segmented-control/segmented-control.component";
import { ToastService } from "@app/shared/toast/toast.service";
import { firstValueFrom } from "rxjs";
import { FEEDBACK_TEXTS } from "./feedback-texts";

const DEFAULT_RETRY_SECONDS = 60;
const HOUR_SECONDS = 3600;

@Component({
    selector: "zx-feedback-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        FormField,
        ModalFrameComponent,
        SegmentedControlComponent,
        TextareaFieldComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="texts.title">
            <form [id]="formId" class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                @if (failure(); as message) {
                    <zx-alert class="zx-content-in" variant="error" (animate.leave)="leave($event)">{{
                        message
                    }}</zx-alert>
                }
                @if (wait.active()) {
                    <zx-alert class="zx-content-in" variant="error" icon="lock_clock" (animate.leave)="leave($event)">
                        {{ texts.limited }}
                        <span class="tabular-nums" aria-live="off" data-testid="retry-clock">{{ waitLabel() }}</span>.
                    </zx-alert>
                }
                <div class="flex flex-col gap-gutter-xs">
                    <span class="font-label text-label-lg text-on-surface" aria-hidden="true">{{ texts.type }}</span>
                    <zx-segmented-control [label]="texts.type" [options]="types" [formField]="feedbackForm.type" />
                </div>
                <zx-textarea-field
                    [label]="texts.message"
                    [placeholder]="texts.placeholder"
                    [rows]="6"
                    [maxlength]="maxLength"
                    [hint]="counter()"
                    [formField]="feedbackForm.message"
                />
                <p class="m-0 font-body text-body-md text-pretty text-on-surface-variant" data-testid="feedback-notice">
                    {{ texts.notice }}
                </p>
            </form>
            <div zxModalFooter class="flex flex-wrap items-center justify-end gap-gutter-sm">
                <button type="button" [class]="secondary" (click)="session.requestClose()">{{ texts.cancel }}</button>
                <button
                    zxButton
                    type="submit"
                    data-testid="submit"
                    [attr.form]="formId"
                    [blocked]="wait.active()"
                    [loading]="feedbackForm().submitting()"
                    [loadingLabel]="texts.sending"
                >
                    {{ texts.send }}
                </button>
            </div>
        </zx-modal-frame>
    `,
})
export class FeedbackDialogComponent {
    private readonly api = inject(FeedbackApi);
    private readonly toasts = inject(ToastService);
    protected readonly session = inject<ModalData>(DIALOG_DATA).session;

    protected readonly texts = FEEDBACK_TEXTS;
    protected readonly leave = leaveItem;
    protected readonly secondary = buttonClasses("secondary");
    protected readonly formId = "zx-feedback-form";
    protected readonly maxLength = MESSAGE_MAX_LENGTH;
    protected readonly types = (Object.keys(FEEDBACK_TYPE_LABELS) as FeedbackType[]).map((value) => ({
        value,
        label: FEEDBACK_TYPE_LABELS[value],
    }));
    protected readonly wait = new Countdown(inject(DestroyRef));
    protected readonly waitLabel = computed(() => {
        const left = this.wait.remaining();
        return left >= HOUR_SECONDS ? `${String(Math.ceil(left / HOUR_SECONDS))} h` : this.wait.clock();
    });
    protected readonly failure = signal<string | null>(null);

    // Se capturan al abrir: después el teclado virtual cambia el tamaño de la ventana.
    private readonly page = pagePath(inject(Router).url);
    private readonly screen = screenSize(inject(DOCUMENT).defaultView);

    private readonly model = signal<{ type: string; message: string }>({ type: "BUG", message: "" });
    protected readonly feedbackForm = form(this.model, (path) => {
        validate(path.message, ({ value }) => {
            const problem = messageProblem(value());
            return problem === null ? undefined : { kind: "message", message: problem };
        });
    });
    protected readonly counter = computed(() => FEEDBACK_TEXTS.counter(this.model().message.length));
    private finished = false;
    private destroyed = false;

    constructor() {
        inject(DestroyRef).onDestroy(() => {
            this.destroyed = true;
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.finished && this.model().message !== "";
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.wait.active() || this.feedbackForm().submitting()) {
            return;
        }
        this.failure.set(null);
        const sent = await submit(this.feedbackForm, {
            action: async () => this.send(),
            onInvalid: () => {
                this.focusInvalid();
            },
        });
        if (!sent) {
            this.focusInvalid();
        }
    }

    private focusInvalid(): void {
        this.feedbackForm().errorSummary().at(0)?.fieldTree().focusBoundControl();
    }

    private async send() {
        const { type, message } = this.model();
        try {
            await firstValueFrom(
                this.api.send({
                    type: type as FeedbackType,
                    message: normalizeMessage(message),
                    ...(this.page === undefined ? {} : { page: this.page }),
                    appVersion: APP_VERSION,
                    ...this.screen,
                }),
            );
        } catch (error) {
            return this.handle(toApiError(error));
        }
        this.finished = true;
        this.toasts.show({ variant: "success", message: FEEDBACK_TEXTS.sent });
        // Si ya se descartó el formulario, cerrar otra vez movería la vista en la que está la persona.
        if (!this.destroyed) {
            await this.session.complete();
        }
        return undefined;
    }

    private handle(error: ApiError) {
        if (error.status === 429 && !isLimitRejection(error)) {
            this.wait.start(error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
            return undefined;
        }
        if (error.status === 400) {
            const bound = bindServerErrors(error, this.feedbackForm);
            const ofMessage = bound.errors.filter((entry) => entry.fieldTree === this.feedbackForm.message);
            if (ofMessage.length === 0 || ofMessage.length < bound.errors.length || bound.unbound.length > 0) {
                this.failure.set(describeApiError(error));
            }
            return ofMessage;
        }
        const lost = error.status >= 500 || error.code === "network_error";
        this.failure.set(lost ? FEEDBACK_TEXTS.unknownResult : describeApiError(error));
        return undefined;
    }
}
