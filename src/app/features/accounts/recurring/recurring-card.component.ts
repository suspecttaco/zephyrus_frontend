import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    CardDirective,
    DatePipe,
    MoneyPipe,
    NOW,
    TIME_ZONE,
    todayCivil,
    type BadgeTone,
} from "@app/shared";
import { CATEGORY_LABELS } from "../movements/movement-model";
import { describeSchedule, dueView, frequencyIcon, type RecurringPayment } from "./recurring-model";
import { RecurringPayments } from "./recurring-payments.service";
import { RECURRING_TEXTS } from "./recurring-texts";

const BASE =
    "inline-flex min-h-11 items-center gap-gutter-xs rounded px-gutter-xs font-label text-label-lg transition-colors duration-state-change hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";
const LINK = `${BASE} text-primary`;
const REMOVE = `${BASE} text-error sm:ml-auto`;

@Component({
    selector: "zx-recurring-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, CardDirective, DatePipe, MoneyPipe, RouterLink],
    host: { class: "block" },
    template: `
        <article zxCard class="flex flex-col gap-gutter-md">
            <div class="flex items-start justify-between gap-gutter-md">
                <div class="flex min-w-0 flex-1 items-start gap-gutter-md">
                    <span
                        class="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-surface-container text-on-surface"
                        aria-hidden="true"
                    >
                        <span class="material-symbols-outlined text-title-md">{{ icon() }}</span>
                    </span>
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <h3 class="font-headline text-title-lg text-on-surface break-words">{{ payment().name }}</h3>
                        <p class="font-label text-label-md text-on-surface-variant">{{ schedule() }}</p>
                        <p class="font-label text-label-md text-on-surface-variant">
                            {{ accountName() }}
                            @if (category(); as label) {
                                · {{ label }}
                            }
                        </p>
                    </div>
                </div>
                <span class="shrink-0 text-right font-mono text-mono-lg tabular-nums text-on-surface">{{
                    payment().amountInCents | zxMoney
                }}</span>
            </div>
            <div class="flex flex-wrap items-center gap-gutter-xs">
                <span class="font-label text-label-md text-on-surface-variant"
                    >{{ texts.nextDue }}: {{ payment().nextDueDate | zxDate: "medium" }}</span
                >
                @if (due(); as when) {
                    <zx-badge [tone]="tones[when.tone]">{{ when.text }}</zx-badge>
                }
                @if (payment().processingDays > 0) {
                    <zx-badge icon="schedule">{{ texts.processingDelay(payment().processingDays) }}</zx-badge>
                }
            </div>
            <div class="flex flex-wrap items-center gap-gutter-sm">
                <a [class]="linkClass" [routerLink]="['/pagos-recurrentes', payment().id]"
                    >{{ texts.viewDetail }}<span class="sr-only"> {{ payment().name }}</span></a
                >
                @if (canWrite()) {
                    <a
                        [class]="linkClass"
                        [routerLink]="['/pagos-recurrentes', payment().id, 'confirmar']"
                        [queryParams]="{ ocurrencia: payment().nextDueDate, origen: 'pagos' }"
                        >{{ texts.confirm }}<span class="sr-only"> {{ payment().name }}</span></a
                    >
                    <a [class]="linkClass" [routerLink]="['/pagos-recurrentes', payment().id, 'editar']"
                        >{{ texts.edit }}<span class="sr-only"> {{ payment().name }}</span></a
                    >
                    <button
                        type="button"
                        [class]="removeClass"
                        [attr.aria-busy]="removing() ? 'true' : null"
                        (click)="remove()"
                    >
                        {{ texts.remove }}<span class="sr-only"> {{ payment().name }}</span>
                    </button>
                }
            </div>
        </article>
    `,
})
export class RecurringCardComponent {
    private readonly payments = inject(RecurringPayments);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly payment = input.required<RecurringPayment>();
    readonly accountName = input.required<string>();
    readonly canWrite = input(false);
    readonly removed = output();

    protected readonly texts = RECURRING_TEXTS;
    protected readonly linkClass = LINK;
    protected readonly removeClass = REMOVE;
    protected readonly removing = signal(false);
    protected readonly tones: Record<"neutral" | "warning" | "error", BadgeTone> = {
        neutral: "neutral",
        warning: "warning",
        error: "error",
    };
    protected readonly icon = computed(() => frequencyIcon(this.payment().frequency));
    protected readonly schedule = computed(() => describeSchedule(this.payment()));
    protected readonly category = computed(() => {
        const category = this.payment().category;
        return category === null ? null : CATEGORY_LABELS[category];
    });
    protected readonly due = computed(() => dueView(this.payment().nextDueDate, todayCivil(this.now(), this.timeZone)));

    protected async remove(): Promise<void> {
        if (this.removing()) {
            return;
        }
        this.removing.set(true);
        try {
            const outcome = await this.payments.remove(this.payment());
            if (outcome.kind === "removed" || outcome.kind === "gone") {
                this.removed.emit();
            }
        } finally {
            this.removing.set(false);
        }
    }
}
