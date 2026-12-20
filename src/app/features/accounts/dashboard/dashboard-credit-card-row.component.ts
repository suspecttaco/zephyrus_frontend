import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    buttonClasses,
    formatDate,
    formatMoney,
    MoneyPipe,
    NOW,
    ProgressBarComponent,
    SplitBarComponent,
    TIME_ZONE,
    ValueFlashDirective,
    type BadgeTone,
} from "@app/shared";
import { CARD_DATE_TEXTS } from "../card-dates-texts";
import { cardDates } from "../card-dates";
import { owedOf, splitDebt, splitFill, type SplitFill } from "../own-vs-owed";
import { usagePercentOf, type DashboardAccounts, type DashboardCard } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { OwnOwedLegendComponent } from "./own-owed-legend.component";

type AccountItem = DashboardAccounts["items"][number];

const ACTION = " whitespace-nowrap";

@Component({
    selector: "zx-dashboard-credit-card-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BadgeComponent,
        MoneyPipe,
        OwnOwedLegendComponent,
        ProgressBarComponent,
        RouterLink,
        SplitBarComponent,
        ValueFlashDirective,
    ],
    host: {
        class: "flex flex-col gap-gutter-sm rounded-md border border-outline-variant bg-background p-gutter-md",
    },
    template: `
        <div class="flex flex-wrap items-start justify-between gap-x-gutter-md gap-y-gutter-xs">
            <div class="flex min-w-0 flex-1 basis-44 flex-col">
                <div class="flex flex-wrap items-center gap-x-gutter-sm">
                    <a
                        class="inline-flex min-h-11 min-w-0 items-center rounded font-title text-title-md text-on-surface break-words hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        [routerLink]="['/cuentas', account().id]"
                        >{{ account().name }}</a
                    >
                    @if (status(); as badge) {
                        <zx-badge class="w-fit" [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                    }
                </div>
                @if (!inMonth() && pendingLine(); as line) {
                    <span
                        class="font-label text-label-md text-on-surface-variant tabular-nums"
                        data-testid="card-pending-dates"
                        >{{ line }}</span
                    >
                }
                <span
                    class="font-label text-label-md text-on-surface-variant tabular-nums"
                    data-testid="card-open-dates"
                >
                    @if (monthLine(); as month) {
                        {{ month }} ·
                    }
                    {{ openLine() }}</span
                >
            </div>
            @if (canPay()) {
                <a
                    class="shrink-0"
                    [class]="payClasses"
                    [routerLink]="['/cortes', account().id, 'pagar']"
                    [queryParams]="{ origen: 'inicio' }"
                    data-testid="card-pay-link"
                    >{{ texts.cardPayLink }}<span class="sr-only"> {{ account().name }}</span></a
                >
            } @else {
                <a
                    class="shrink-0"
                    [class]="cutoffsClasses"
                    [routerLink]="cutoffsLink()"
                    data-testid="card-cutoffs-link"
                    >{{ texts.cardCutoffsLink }}<span class="sr-only"> de {{ account().name }}</span></a
                >
            }
        </div>
        @if (percent() !== null) {
            @if (fill(); as split) {
                <zx-split-bar
                    [label]="texts.splitLabel(money(own()), money(owed()))"
                    [ownPercent]="split.ownPercent"
                    [owedPercent]="split.owedPercent"
                />
                <zx-own-owed-legend
                    [own]="own()"
                    [owed]="owed()"
                    ownTestId="card-own"
                    owedTestId="card-owed"
                    [ownKey]="account().id + ':own'"
                    [owedKey]="account().id + ':owed'"
                />
            } @else {
                <zx-progress-bar [label]="texts.cardUsage(percent() ?? 0)" [value]="percent() ?? 0" />
            }
        }
        <div
            class="flex flex-wrap items-baseline justify-between gap-x-gutter-md gap-y-gutter-xs font-mono text-label-md tabular-nums"
        >
            <span class="min-w-0 break-words text-on-surface-variant">
                {{ texts.cardCreditUsed }}
                <span
                    class="rounded-sm text-on-surface"
                    [zxValueFlash]="used()"
                    [zxValueFlashKey]="account().id + ':used'"
                    data-testid="card-used"
                    >{{ used() | zxMoney }}</span
                >
                @if (account().creditLimitInCents; as limit) {
                    {{ texts.creditOf }} <span data-testid="card-limit">{{ limit | zxMoney }}</span>
                }
                @if (percent() !== null) {
                    · {{ percent() }} %
                }
            </span>
            @if (account().creditLimitInCents !== null) {
                <span class="whitespace-nowrap text-primary" data-testid="card-available">{{
                    texts.cardAvailableShort(money(account().availableCreditInCents))
                }}</span>
            }
        </div>
    `,
})
export class DashboardCreditCardRowComponent {
    readonly account = input.required<AccountItem>();
    readonly card = input<DashboardCard | null>(null);
    readonly today = input.required<string>();
    readonly canWrite = input(false);

    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly payClasses = buttonClasses("primary") + ACTION;
    protected readonly cutoffsClasses = buttonClasses("secondary") + ACTION;
    protected readonly monthLine = computed(() => {
        const due = this.card()?.dueThisMonthInCents ?? 0;
        return due > 0 ? DASHBOARD_TEXTS.cardMonthLine(formatMoney(due)) : null;
    });
    protected readonly used = computed(() => this.account().usedCreditInCents ?? 0);
    protected readonly percent = computed(() => usagePercentOf(this.used(), this.account().creditLimitInCents));
    protected readonly owed = computed(() => owedOf(this.account().owedToMeInCents));
    protected readonly own = computed(() => this.card()?.ownShareInCents ?? this.account().ownShareInCents ?? 0);
    protected readonly canPay = computed(() => this.canWrite() && this.used() > 0);
    protected readonly inMonth = computed(() => (this.card()?.dueThisMonthInCents ?? 0) > 0);
    protected readonly dates = computed(() => {
        const data = this.card();
        return data === null ? null : cardDates(data, this.today());
    });
    protected readonly pendingLine = computed(() => {
        const pending = this.dates()?.pending;
        return pending
            ? CARD_DATE_TEXTS.closedPair(this.day(pending.statementCutOff), this.day(pending.dueDate))
            : null;
    });
    protected readonly openLine = computed(() => {
        const open = this.dates()?.open;
        return open
            ? CARD_DATE_TEXTS.openPair(this.day(open.cutOff), this.day(open.dueDate))
            : CARD_DATE_TEXTS.noCutOff;
    });
    protected readonly cutoffsLink = computed(() =>
        this.card() === null || this.card()?.cutOffDay === null ? ["/cortes"] : ["/cortes", this.account().id],
    );
    protected readonly fill = computed((): SplitFill | null => {
        const used = this.percent();
        const data = this.card();
        const split =
            data === null
                ? splitDebt(this.own() + this.owed(), this.account().ownShareInCents, this.account().owedToMeInCents)
                : splitDebt(data.totalDebtInCents, data.ownShareInCents, data.owedToMeInCents);
        return used === null || split === null ? null : splitFill(used, split);
    });
    protected readonly status = computed((): { text: string; tone: BadgeTone; icon: string } | null => {
        const data = this.card();
        if (data === null) {
            return null;
        }
        if (data.dueThisMonthInCents > 0) {
            return { text: DASHBOARD_TEXTS.cardDueThisMonth, tone: "warning", icon: "event_upcoming" };
        }
        return data.usedCreditInCents > 0
            ? { text: DASHBOARD_TEXTS.cardOutsideMonth, tone: "neutral", icon: "event" }
            : { text: DASHBOARD_TEXTS.cardNoBalance, tone: "success", icon: "check_circle" };
    });

    protected money(cents: number | null): string {
        return formatMoney(cents ?? 0);
    }

    private day(iso: string): string {
        return formatDate(iso, { now: this.now(), timeZone: this.timeZone }, "day");
    }
}
