import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    formatDate,
    formatMoney,
    MoneyPipe,
    NOW,
    ProgressBarComponent,
    SplitBarComponent,
    TIME_ZONE,
    ValueFlashDirective,
} from "@app/shared";
import { CARD_DATE_TEXTS } from "../card-dates-texts";
import { cardDates } from "../card-dates";
import { owedOf, splitDebt, splitFill, type SplitFill } from "../own-vs-owed";
import { usagePercentOf, type DashboardAccounts, type DashboardCard } from "./dashboard-model";
import { PILL_CARD_FILLED, PILL_CARD_OUTLINED } from "./dashboard-styles";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { OwnOwedLegendComponent } from "./own-owed-legend.component";

type AccountItem = DashboardAccounts["items"][number];

@Component({
    selector: "zx-dashboard-credit-card-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MoneyPipe,
        OwnOwedLegendComponent,
        ProgressBarComponent,
        RouterLink,
        SplitBarComponent,
        ValueFlashDirective,
    ],
    host: {
        class: "flex flex-col gap-gutter-sm rounded-md border border-outline-variant bg-background p-gutter-md md:gap-2 md:p-3.5",
    },
    template: `
        <div class="flex items-center justify-between gap-gutter-sm md:gap-2">
            <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-x-gutter-sm md:gap-2">
                    <a
                        class="min-w-0 rounded font-title text-title-md text-on-surface break-words hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:text-sm md:font-semibold"
                        [routerLink]="['/cuentas', account().id]"
                        >{{ account().name }}</a
                    >
                    @if (status(); as badge) {
                        <span
                            class="inline-flex items-center rounded-full bg-primary-container px-gutter-sm py-0.5 font-label text-label-md text-primary md:px-2 md:text-[11px] md:font-medium"
                            >{{ badge.text }}</span
                        >
                    }
                </div>
                <span
                    class="block font-body text-body-md text-on-surface-variant tabular-nums md:text-xs"
                    data-testid="card-open-dates"
                >
                    @if (monthLine(); as month) {
                        {{ month }} ·
                    }
                    @if (limitLine(); as limit) {
                        {{ limit }} ·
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
        @if (used() > 0) {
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
                class="flex items-center justify-between gap-gutter-sm font-mono text-label-md tabular-nums md:gap-2 md:text-xs"
            >
                <span class="min-w-0 whitespace-nowrap text-on-surface-variant md:font-sans">
                    {{ texts.cardDebt }}
                    <span
                        class="rounded-sm"
                        [zxValueFlash]="used()"
                        [zxValueFlashKey]="account().id + ':used'"
                        data-testid="card-used"
                        >{{ used() | zxMoney }}</span
                    >
                    @if (account().creditLimitInCents; as limit) {
                        / <span data-testid="card-limit">{{ limit | zxMoney }}</span>
                    }
                    @if (percent() !== null) {
                        ({{ percent() }}%)
                    }
                </span>
                @if (account().creditLimitInCents !== null) {
                    <span class="shrink-0 whitespace-nowrap text-primary md:font-medium" data-testid="card-available">{{
                        texts.cardAvailableShort(money(account().availableCreditInCents))
                    }}</span>
                }
            </div>
        }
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
    protected readonly payClasses = PILL_CARD_FILLED;
    protected readonly cutoffsClasses = PILL_CARD_OUTLINED;
    protected readonly monthLine = computed(() => {
        const due = this.card()?.dueThisMonthInCents ?? 0;
        return due > 0 ? DASHBOARD_TEXTS.cardMonthLine(formatMoney(due)) : null;
    });
    protected readonly used = computed(() => this.account().usedCreditInCents ?? 0);
    protected readonly percent = computed(() => usagePercentOf(this.used(), this.account().creditLimitInCents));
    protected readonly owed = computed(() => owedOf(this.account().owedToMeInCents));
    protected readonly own = computed(() => this.card()?.ownShareInCents ?? this.account().ownShareInCents ?? 0);
    protected readonly fill = computed((): SplitFill | null => {
        const used = this.percent();
        const data = this.card();
        const split =
            data === null
                ? splitDebt(this.own() + this.owed(), this.account().ownShareInCents, this.account().owedToMeInCents)
                : splitDebt(data.totalDebtInCents, data.ownShareInCents, data.owedToMeInCents);
        return used === null || split === null ? null : splitFill(used, split);
    });
    protected readonly canPay = computed(() => this.canWrite() && this.used() > 0);
    protected readonly dates = computed(() => {
        const data = this.card();
        return data === null ? null : cardDates(data, this.today());
    });
    protected readonly openLine = computed(() => {
        const open = this.dates()?.open;
        return open
            ? DASHBOARD_TEXTS.cardDates(this.day(open.cutOff), this.day(open.dueDate))
            : CARD_DATE_TEXTS.noCutOff;
    });
    protected readonly limitLine = computed(() =>
        this.used() === 0 && this.account().creditLimitInCents !== null
            ? DASHBOARD_TEXTS.cardLimitLine(formatMoney(this.account().creditLimitInCents ?? 0))
            : null,
    );
    protected readonly cutoffsLink = computed(() =>
        this.card() === null || this.card()?.cutOffDay === null ? ["/cortes"] : ["/cortes", this.account().id],
    );
    protected readonly status = computed((): { text: string } | null => {
        const data = this.card();
        if (data === null) {
            return null;
        }
        return data.usedCreditInCents > 0 ? null : { text: DASHBOARD_TEXTS.cardNoBalance };
    });

    protected money(cents: number | null): string {
        return formatMoney(cents ?? 0);
    }

    private day(iso: string): string {
        return formatDate(iso, { now: this.now(), timeZone: this.timeZone }, "day");
    }
}
