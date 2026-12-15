import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    CardDirective,
    ChipGroupComponent,
    DatePipe,
    MoneyPipe,
    type BadgeTone,
    type ChipOption,
} from "@app/shared";
import {
    describeDue,
    groupDebtItems,
    WINDOW_DAYS,
    type DashboardSummary,
    type UpcomingKind,
    type UpcomingRow,
    type WindowDays,
} from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

const ICONS: Record<UpcomingKind, string> = {
    CARD_PAYMENT: "credit_card",
    INSTALLMENT: "event_repeat",
    RECURRING_PAYMENT: "autorenew",
    DEBT: "handshake",
};

const OPTIONS: ChipOption[] = WINDOW_DAYS.map((days) => ({
    value: String(days),
    label: DASHBOARD_TEXTS.upcomingDays(days),
}));

@Component({
    selector: "zx-dashboard-upcoming",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, CardDirective, ChipGroupComponent, DatePipe, MoneyPipe, RouterLink],
    host: { class: "block" },
    template: `
        <section zxCard class="flex h-full flex-col gap-gutter-md" aria-labelledby="dash-upcoming-title">
            <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                <h2 id="dash-upcoming-title" class="font-title text-title-lg text-on-surface">
                    {{ texts.upcomingTitle }}
                </h2>
                <zx-chip-group
                    [label]="texts.upcomingWindow"
                    [options]="options"
                    [value]="selected()"
                    (valueChange)="daysChanged.emit(toDays($event))"
                />
            </div>
            @for (key of [days()]; track key) {
                <div class="zx-content-in flex flex-col gap-gutter-sm">
                    @if (rows().length === 0) {
                        <p class="rounded bg-surface-container-low p-gutter-md text-body-md text-on-surface-variant">
                            {{ texts.upcomingEmpty(days()) }}
                        </p>
                    } @else {
                        <ul role="list" class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                            @for (row of rows(); track row.key; let i = $index) {
                                <li
                                    class="zx-item-in flex items-start gap-gutter-md py-gutter-md"
                                    [style.--zx-index]="stagger(i)"
                                >
                                    <span
                                        class="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-surface-container text-on-surface"
                                        aria-hidden="true"
                                    >
                                        <span class="material-symbols-outlined text-title-md">{{
                                            icons[row.kind]
                                        }}</span>
                                    </span>
                                    <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                                        <span class="font-title text-title-md text-on-surface break-words">
                                            <span class="sr-only">{{ texts.kinds[row.kind] }}: </span>
                                            @if (row.sourceId; as card) {
                                                <a
                                                    class="inline-flex min-h-11 items-center rounded text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                    [routerLink]="['/cortes', card]"
                                                    >{{ row.title }}</a
                                                >
                                            } @else if (row.recurringId; as payment) {
                                                <a
                                                    class="inline-flex min-h-11 items-center rounded text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                    [routerLink]="['/pagos-recurrentes', payment]"
                                                    >{{ row.title }}</a
                                                >
                                            } @else {
                                                {{ row.title }}
                                            }
                                        </span>
                                        <span class="font-label text-label-md text-on-surface-variant">
                                            @if (row.accountName) {
                                                {{ row.accountName }}
                                            }
                                            @if (row.installmentNumber !== null && row.totalInstallments !== null) {
                                                @if (row.accountName) {
                                                    ·
                                                }
                                                {{
                                                    texts.installmentNumber(
                                                        row.installmentNumber,
                                                        row.totalInstallments
                                                    )
                                                }}
                                            }
                                            @if (row.payments !== null) {
                                                {{ texts.debtPayments(row.payments) }}
                                            }
                                        </span>
                                        <span class="flex flex-wrap items-center gap-gutter-xs">
                                            @if (row.dueDate) {
                                                <span class="font-label text-label-md text-on-surface-variant">{{
                                                    row.dueDate | zxDate: "medium"
                                                }}</span>
                                                @if (due(row); as when) {
                                                    <zx-badge [tone]="tones[when.tone]">{{ when.text }}</zx-badge>
                                                }
                                            } @else {
                                                <zx-badge icon="all_inclusive">{{ texts.noDeadline }}</zx-badge>
                                            }
                                        </span>
                                        @if (canWrite() && row.recurringId && row.firstOfPayment) {
                                            <a
                                                class="inline-flex min-h-11 w-fit items-center rounded font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                [routerLink]="['/pagos-recurrentes', row.recurringId, 'confirmar']"
                                                [queryParams]="confirmQuery(row)"
                                                >{{ texts.confirmPayment
                                                }}<span class="sr-only"> {{ row.title }}</span></a
                                            >
                                        }
                                    </div>
                                    <span class="shrink-0 text-right font-mono text-mono-md tabular-nums">{{
                                        row.amountInCents | zxMoney
                                    }}</span>
                                </li>
                            }
                        </ul>
                    }
                    @if (truncated()) {
                        <p class="font-label text-label-md text-on-surface-variant">{{ texts.upcomingTruncated }}</p>
                    }
                </div>
            }
        </section>
    `,
})
export class DashboardUpcomingComponent {
    readonly summary = input.required<DashboardSummary>();
    readonly days = input.required<WindowDays>();
    readonly canWrite = input(false);
    readonly daysChanged = output<WindowDays>();

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly options = OPTIONS;
    protected readonly icons = ICONS;
    protected readonly tones: Record<"neutral" | "warning" | "error", BadgeTone> = {
        neutral: "neutral",
        warning: "warning",
        error: "error",
    };
    protected readonly selected = computed(() => String(this.days()));
    protected readonly rows = computed(() => groupDebtItems(this.summary().upcoming.items));
    protected readonly truncated = computed(() => this.summary().upcoming.truncated);

    protected due(row: UpcomingRow) {
        return describeDue(row.daysUntilDue);
    }

    protected confirmQuery(row: UpcomingRow): Record<string, string> {
        return row.dueDate === null ? { origen: "inicio" } : { ocurrencia: row.dueDate, origen: "inicio" };
    }

    protected toDays(value: string): WindowDays {
        return WINDOW_DAYS.find((days) => String(days) === value) ?? this.days();
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
