import type { AnimationCallbackEvent } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { DatePipe, formatMoney, leavePane, MoneyPipe, paneClass } from "@app/shared";
import {
    buildCalendar,
    calendarWindow,
    WINDOW_SIZE,
    type CalendarRow,
    type CalendarState,
    type PurchaseCycle,
} from "./installment-schedule";
import type { InstallmentPurchase } from "./installment-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const MAX_STAGGER = 6;

interface StateView {
    label: string;
    classes: string;
    icon: string;
}

const STATES: Record<CalendarState, StateView> = {
    charged: {
        label: INSTALLMENT_TEXTS.stateCharged,
        classes: "bg-success-container text-on-success-container",
        icon: "check_circle",
    },
    next: { label: INSTALLMENT_TEXTS.stateNext, classes: "bg-primary/10 text-primary", icon: "schedule" },
    pending: {
        label: INSTALLMENT_TEXTS.statePending,
        classes: "bg-surface-container text-on-surface-variant",
        icon: "calendar_today",
    },
    advanced: {
        label: INSTALLMENT_TEXTS.stateAdvanced,
        classes: "bg-success-container text-on-success-container",
        icon: "fast_forward",
    },
    cancelled: {
        label: INSTALLMENT_TEXTS.stateCancelled,
        classes: "bg-surface-container text-on-surface-variant",
        icon: "cancel",
    },
};

@Component({
    selector: "zx-installment-calendar",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, MoneyPipe],
    host: { class: "block" },
    template: `
        <section
            class="overflow-hidden rounded-lg border border-outline-variant bg-surface"
            aria-labelledby="installment-calendar-title"
        >
            <div class="flex flex-col gap-gutter-xs border-b border-outline-variant p-gutter-lg sm:p-gutter-xl">
                <h2 id="installment-calendar-title" class="font-headline text-headline-md text-on-surface">
                    {{ texts.calendarTitle }}
                </h2>
                <p class="font-body text-body-md text-on-surface-variant">{{ hint() }}</p>
            </div>
            <div class="grid">
                @for (key of [expanded()]; track key) {
                    <div [class]="paneClasses()" (animate.leave)="leaveBackward($event)">
                        <ol class="m-0 flex min-h-0 list-none flex-col divide-y divide-outline-variant p-0">
                            @for (row of visible().rows; track row.number; let i = $index) {
                                <li
                                    class="zx-item-in flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md transition-colors duration-state-change sm:px-gutter-xl"
                                    [style.--zx-index]="stagger(i)"
                                    [attr.data-state]="row.state"
                                    [class]="row.state === 'next' ? 'bg-primary-container/20' : ''"
                                >
                                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                                        <span class="font-label text-label-lg tabular-nums text-on-surface">{{
                                            texts.rowTitle(row.number, total())
                                        }}</span>
                                        @if (row.date; as date) {
                                            <span
                                                class="font-label text-label-sm tabular-nums text-on-surface-variant"
                                                >{{ date | zxDate: "short" }}</span
                                            >
                                        } @else if (expectsDate(row)) {
                                            <span
                                                class="font-label text-label-sm tabular-nums text-on-surface-variant"
                                                >{{ texts.noDate }}</span
                                            >
                                        }
                                    </div>
                                    <div class="flex flex-col items-end gap-gutter-xs">
                                        <span
                                            class="inline-flex items-center gap-gutter-xs rounded-full px-gutter-sm py-gutter-xs font-label text-label-sm"
                                            [class]="view(row).classes"
                                        >
                                            <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{
                                                view(row).icon
                                            }}</span>
                                            {{ view(row).label }}
                                        </span>
                                        <span class="font-mono text-mono-md tabular-nums text-on-surface">{{
                                            row.amountInCents | zxMoney
                                        }}</span>
                                        @if (row.partialInCents > 0) {
                                            <span class="font-label text-label-sm text-on-surface-variant">{{
                                                texts.withPartial(money(row.partialInCents))
                                            }}</span>
                                        }
                                    </div>
                                </li>
                            }
                        </ol>
                    </div>
                }
            </div>
            @if (rows().length > windowSize) {
                <div class="border-t border-outline-variant px-gutter-lg py-gutter-sm sm:px-gutter-xl">
                    <button
                        type="button"
                        class="inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-primary transition-colors duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100"
                        [attr.aria-expanded]="expanded() ? 'true' : 'false'"
                        (click)="toggle()"
                    >
                        {{ expanded() ? texts.showLess : texts.showAll(rows().length) }}
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">{{
                            expanded() ? "expand_less" : "expand_more"
                        }}</span>
                    </button>
                </div>
            }
        </section>
    `,
})
export class InstallmentCalendarComponent {
    readonly purchase = input.required<InstallmentPurchase>();
    readonly cutOffDay = input<number | null>(null);
    readonly cycle = input<PurchaseCycle>("NEXT");

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly windowSize = WINDOW_SIZE;
    protected readonly expanded = signal(false);
    private readonly animate = signal(false);

    protected readonly total = computed(() => this.purchase().totalInstallments);
    protected readonly rows = computed(() => buildCalendar(this.purchase(), this.cutOffDay(), this.cycle()));
    protected readonly visible = computed(() => calendarWindow(this.rows(), this.expanded()));
    protected readonly paneClasses = computed(() => paneClass(this.animate() ? "forward" : null));
    protected readonly hint = computed(() =>
        this.cutOffDay() === null ? INSTALLMENT_TEXTS.calendarHintDay : INSTALLMENT_TEXTS.calendarHintCutOff,
    );

    protected view(row: CalendarRow): StateView {
        return STATES[row.state];
    }

    protected expectsDate(row: CalendarRow): boolean {
        return row.state === "next" || row.state === "pending";
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected toggle(): void {
        this.animate.set(true);
        this.expanded.update((value) => !value);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }
}
