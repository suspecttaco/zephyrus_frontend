import type { AnimationCallbackEvent } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import {
    BadgeComponent,
    CardDirective,
    DatePipe,
    formatMoney,
    leavePane,
    MoneyPipe,
    paneClass,
    type BadgeTone,
} from "@app/shared";
import {
    buildCalendar,
    calendarWindow,
    WINDOW_SIZE,
    type CalendarRow,
    type CalendarState,
} from "./installment-schedule";
import type { InstallmentPurchase } from "./installment-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const MAX_STAGGER = 6;

interface StateView {
    label: string;
    tone: BadgeTone;
    icon: string;
}

const STATES: Record<CalendarState, StateView> = {
    charged: { label: INSTALLMENT_TEXTS.stateCharged, tone: "success", icon: "check_circle" },
    next: { label: INSTALLMENT_TEXTS.stateNext, tone: "info", icon: "schedule" },
    pending: { label: INSTALLMENT_TEXTS.statePending, tone: "neutral", icon: "event" },
    advanced: { label: INSTALLMENT_TEXTS.stateAdvanced, tone: "success", icon: "fast_forward" },
    cancelled: { label: INSTALLMENT_TEXTS.stateCancelled, tone: "neutral", icon: "cancel" },
};

@Component({
    selector: "zx-installment-calendar",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, CardDirective, DatePipe, MoneyPipe],
    host: { class: "block" },
    template: `
        <section zxCard class="flex flex-col gap-gutter-md" aria-labelledby="installment-calendar-title">
            <div class="flex flex-col gap-gutter-xs">
                <h2 id="installment-calendar-title" class="font-headline text-title-lg text-on-surface">
                    {{ texts.calendarTitle }}
                </h2>
                <p class="text-body-md text-on-surface-variant">{{ hint() }}</p>
            </div>
            <div class="grid">
                @for (key of [expanded()]; track key) {
                    <div [class]="paneClasses()" (animate.leave)="leaveBackward($event)">
                        <ol class="m-0 flex min-h-0 list-none flex-col divide-y divide-outline-variant p-0">
                            @for (row of visible().rows; track row.number; let i = $index) {
                                <li
                                    class="zx-item-in flex flex-wrap items-center justify-between gap-gutter-sm py-gutter-sm transition-colors duration-state-change"
                                    [style.--zx-index]="stagger(i)"
                                    [attr.data-state]="row.state"
                                    [class.bg-surface-container-low]="row.state === 'next'"
                                >
                                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                                        <span class="font-title text-title-md text-on-surface">{{
                                            texts.rowTitle(row.number, total())
                                        }}</span>
                                        @if (row.date; as date) {
                                            <span class="font-label text-label-md text-on-surface-variant">{{
                                                date | zxDate: "short"
                                            }}</span>
                                        } @else if (expectsDate(row)) {
                                            <span class="font-label text-label-md text-on-surface-variant">{{
                                                texts.noDate
                                            }}</span>
                                        }
                                    </div>
                                    <div class="flex flex-col items-end gap-gutter-xs">
                                        <zx-badge [tone]="view(row).tone" [icon]="view(row).icon">{{
                                            view(row).label
                                        }}</zx-badge>
                                        <span class="font-mono text-mono-md tabular-nums text-on-surface">{{
                                            row.amountInCents | zxMoney
                                        }}</span>
                                        @if (row.partialInCents > 0) {
                                            <span class="font-label text-label-md text-on-surface-variant">{{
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
            }
        </section>
    `,
})
export class InstallmentCalendarComponent {
    readonly purchase = input.required<InstallmentPurchase>();
    readonly cutOffDay = input<number | null>(null);

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly windowSize = WINDOW_SIZE;
    protected readonly expanded = signal(false);
    private readonly animate = signal(false);

    protected readonly total = computed(() => this.purchase().totalInstallments);
    protected readonly rows = computed(() => buildCalendar(this.purchase(), this.cutOffDay()));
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
