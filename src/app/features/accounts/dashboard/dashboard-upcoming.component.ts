import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    CardDirective,
    ChipGroupComponent,
    DatePipe,
    DisclosureComponent,
    formatDate,
    MoneyPipe,
    NOW,
    TIME_ZONE,
    type BadgeTone,
    type ChipOption,
} from "@app/shared";
import { cardDates } from "../card-dates";
import { CARD_DATE_TEXTS } from "../card-dates-texts";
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
import { splitUpcoming, upcomingIncomplete } from "./owes-month";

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

const LINK =
    "inline-flex min-h-11 items-center rounded text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-dashboard-upcoming",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BadgeComponent,
        CardDirective,
        ChipGroupComponent,
        DatePipe,
        DisclosureComponent,
        MoneyPipe,
        NgTemplateOutlet,
        RouterLink,
    ],
    host: { class: "block" },
    template: `
        <section zxCard density="compact" class="flex flex-col gap-gutter-sm" aria-labelledby="dash-upcoming-title">
            <div class="flex flex-wrap items-center justify-between gap-x-gutter-md gap-y-gutter-xs">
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
                <div class="zx-content-in flex flex-col gap-gutter-xs">
                    @if (rows().length === 0) {
                        <p class="m-0 font-label text-label-md text-on-surface-variant">
                            {{ texts.upcomingEmpty(days()) }}
                        </p>
                    } @else {
                        <ul
                            role="list"
                            class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                            data-testid="upcoming-list"
                        >
                            @for (row of split().shown; track row.key; let i = $index) {
                                <ng-container [ngTemplateOutlet]="line" [ngTemplateOutletContext]="{ row, i }" />
                            }
                        </ul>
                        @if (split().rest.length > 0) {
                            <zx-disclosure [label]="texts.seeMore(split().rest.length)">
                                <ul
                                    role="list"
                                    class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                                    data-testid="upcoming-rest"
                                >
                                    @for (row of split().rest; track row.key) {
                                        <ng-container
                                            [ngTemplateOutlet]="line"
                                            [ngTemplateOutletContext]="{ row, i: 0 }"
                                        />
                                    }
                                </ul>
                            </zx-disclosure>
                        }
                    }
                    @if (incomplete()) {
                        <p
                            class="m-0 font-label text-label-md text-on-surface-variant"
                            data-testid="upcoming-truncated"
                        >
                            {{ texts.upcomingTruncated }}
                        </p>
                    }
                </div>
            }
        </section>

        <ng-template #line let-row="row" let-i="i">
            <li class="zx-item-in flex items-start gap-gutter-sm py-gutter-xs" [style.--zx-index]="stagger(i)">
                <span
                    class="mt-gutter-sm flex h-8 w-8 shrink-0 items-center justify-center rounded bg-surface-container text-on-surface"
                    aria-hidden="true"
                >
                    <span class="material-symbols-outlined text-title-md">{{ icon(row) }}</span>
                </span>
                <div class="flex min-w-0 flex-1 flex-col">
                    <span class="font-title text-title-md text-on-surface break-words">
                        <span class="sr-only">{{ kindLabel(row) }}: </span>
                        @if (row.sourceId; as card) {
                            <a [class]="link" [routerLink]="['/cortes', card]">{{ row.title }}</a>
                        } @else if (row.recurringId; as payment) {
                            <a [class]="link" [routerLink]="['/pagos-recurrentes', payment]">{{ row.title }}</a>
                        } @else {
                            <span class="inline-block py-gutter-sm">{{ row.title }}</span>
                        }
                    </span>
                    <span
                        class="-mt-gutter-sm flex flex-wrap items-center gap-x-gutter-sm gap-y-gutter-xs font-label text-label-md text-on-surface-variant"
                    >
                        @if (support(row); as text) {
                            <span class="break-words">{{ text }}</span>
                        }
                        @if (row.dueDate) {
                            <span>{{ row.dueDate | zxDate: "short" }}</span>
                            @if (due(row); as when) {
                                <zx-badge [tone]="tones[when.tone]">{{ when.text }}</zx-badge>
                            }
                        } @else {
                            <zx-badge icon="all_inclusive">{{ texts.noDeadline }}</zx-badge>
                        }
                        @if (canWrite() && row.recurringId && row.firstOfPayment && !covered(row)) {
                            <a
                                [class]="link"
                                [routerLink]="['/pagos-recurrentes', row.recurringId, 'confirmar']"
                                [queryParams]="confirmQuery(row)"
                                >{{ texts.confirmPayment }}<span class="sr-only"> {{ row.title }}</span></a
                            >
                        }
                    </span>
                </div>
                <span class="shrink-0 pt-gutter-sm text-right font-mono text-mono-md tabular-nums">{{
                    row.amountInCents | zxMoney
                }}</span>
            </li>
        </ng-template>
    `,
})
export class DashboardUpcomingComponent {
    readonly summary = input.required<DashboardSummary>();
    readonly days = input.required<WindowDays>();
    readonly canWrite = input(false);
    readonly coveredActions = input<ReadonlySet<string>>(new Set());
    readonly daysChanged = output<WindowDays>();

    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly options = OPTIONS;
    protected readonly link = LINK;
    protected readonly tones: Record<"neutral" | "warning" | "error", BadgeTone> = {
        neutral: "neutral",
        warning: "warning",
        error: "error",
    };
    protected readonly selected = computed(() => String(this.days()));
    protected readonly rows = computed(() => groupDebtItems(this.summary().upcoming.items));
    protected readonly split = computed(() => splitUpcoming(this.rows()));
    protected readonly incomplete = computed(() =>
        upcomingIncomplete(this.summary().upcoming, this.summary().today, this.days()),
    );
    private readonly cardsById = computed(
        () => new Map(this.summary().owes.cards.map((card) => [card.accountId, card])),
    );

    protected icon(row: UpcomingRow): string {
        return ICONS[row.kind];
    }

    protected kindLabel(row: UpcomingRow): string {
        return DASHBOARD_TEXTS.kinds[row.kind];
    }

    protected due(row: UpcomingRow) {
        return describeDue(row.daysUntilDue);
    }

    protected covered(row: UpcomingRow): boolean {
        return this.coveredActions().has(`${row.recurringId ?? ""}|${row.dueDate ?? ""}`);
    }

    protected support(row: UpcomingRow): string | null {
        const parts: string[] = [];
        if (row.kind === "CARD_PAYMENT") {
            const state = this.cardState(row);
            if (state !== null) {
                parts.push(state);
            }
        } else if (row.accountName) {
            parts.push(row.accountName);
        }
        if (row.installmentNumber !== null && row.totalInstallments !== null) {
            parts.push(DASHBOARD_TEXTS.installmentNumber(row.installmentNumber, row.totalInstallments));
        }
        if (row.payments !== null) {
            parts.push(DASHBOARD_TEXTS.debtPayments(row.payments));
        }
        return parts.length > 0 ? parts.join(" · ") : null;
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

    private cardState(row: UpcomingRow): string | null {
        const card = row.sourceId === null ? undefined : this.cardsById().get(row.sourceId);
        if (card === undefined || row.dueDate === null) {
            return null;
        }
        const dates = cardDates(card, this.summary().today);
        const day = (iso: string) => formatDate(iso, { now: this.now(), timeZone: this.timeZone }, "day");
        if (dates.pending?.dueDate === row.dueDate) {
            return CARD_DATE_TEXTS.closedStateLabel(day(dates.pending.statementCutOff));
        }
        return dates.open?.dueDate === row.dueDate ? CARD_DATE_TEXTS.openStateLabel(day(dates.open.cutOff)) : null;
    }
}
