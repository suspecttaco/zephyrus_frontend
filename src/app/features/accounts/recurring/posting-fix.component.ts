import { ChangeDetectionStrategy, Component, inject, input, linkedSignal, output, signal } from "@angular/core";
import { form, FormField, submit, validate } from "@angular/forms/signals";
import { AlertComponent, ButtonComponent, DateFieldComponent, DatePipe } from "@app/shared";
import { postedRangeError, type Occurrence } from "./recurring-model";
import { RecurringPayments } from "./recurring-payments.service";
import { RECURRING_TEXTS } from "./recurring-texts";

@Component({
    selector: "zx-posting-fix",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, DateFieldComponent, DatePipe, FormField],
    host: { class: "block" },
    template: `
        <form
            class="flex flex-col gap-gutter-sm rounded border border-outline-variant bg-surface-container-low p-gutter-md"
            novalidate
            [attr.aria-label]="texts.fixTitle"
            (submit)="onSubmit($event)"
        >
            <h4 class="font-title text-title-md text-on-surface">{{ texts.fixTitle }}</h4>
            <p class="text-body-md text-on-surface-variant">
                {{ texts.fixPaidOn }}
                <span class="font-mono text-mono-md tabular-nums">{{ paidDate() | zxDate: "medium" }}</span>
            </p>
            <div class="grid empty:hidden">
                @if (error(); as message) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <zx-alert variant="error">{{ message }}</zx-alert>
                        </div>
                    </div>
                }
            </div>
            <zx-date-field [label]="texts.postedDate" [hint]="texts.postedHint" [formField]="fixForm.posted" />
            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                <button type="button" zxButton variant="secondary" (click)="closed.emit()">
                    {{ texts.cancel }}
                </button>
                <button zxButton type="submit" [loading]="fixForm().submitting()" [loadingLabel]="texts.saving">
                    {{ texts.fixSave }}
                </button>
            </div>
        </form>
    `,
})
export class PostingFixComponent {
    private readonly payments = inject(RecurringPayments);

    readonly paymentId = input.required<string>();
    readonly date = input.required<string>();
    readonly accountId = input.required<string>();
    readonly movementId = input.required<string>();
    readonly paidDate = input.required<string>();
    readonly postedDate = input.required<string>();
    readonly saved = output<Occurrence>();
    readonly closed = output();
    readonly gone = output();

    protected readonly texts = RECURRING_TEXTS;
    protected readonly error = signal<string | null>(null);
    private readonly model = linkedSignal(() => ({ posted: this.postedDate() }));
    protected readonly fixForm = form(this.model, (path) => {
        validate(path.posted, ({ value }) => {
            const message = postedRangeError(this.paidDate(), value());
            return message === null ? undefined : { kind: "range", message };
        });
    });

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        this.error.set(null);
        await submit(this.fixForm, {
            action: async () => {
                await this.send();
                return undefined;
            },
            onInvalid: () => {
                this.fixForm().errorSummary().at(0)?.fieldTree().focusBoundControl();
            },
        });
    }

    private async send(): Promise<void> {
        const outcome = await this.payments.fixPosting(
            this.accountId(),
            this.movementId(),
            this.paidDate(),
            this.model().posted,
        );
        switch (outcome.kind) {
            case "ok":
                try {
                    const occurrence = await this.payments.occurrenceOn(this.paymentId(), this.date());
                    if (occurrence === null) {
                        this.gone.emit();
                    } else {
                        this.saved.emit(occurrence);
                    }
                } catch {
                    this.error.set(this.texts.fixRefreshFailed);
                }
                return;
            case "gone":
                this.gone.emit();
                return;
            case "busy":
                return;
            case "invalid":
            case "error":
                this.error.set(outcome.message);
                return;
        }
    }
}
