import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatMoney, MoneyPipe, RingGaugeComponent, ValueFlashDirective } from "@app/shared";
import type { MovementTotals } from "../movements/movement-model";
import { MOVEMENT_TEXTS } from "../movements/movements-texts";
import type { DashboardAccounts } from "./dashboard-model";
import { BLOCK } from "./dashboard-styles";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import {
    afterMonthOf,
    creditPercentOf,
    creditRingSegments,
    creditSupport,
    flowPercent,
    flowRingSegments,
    spentBar,
    typeBalance,
} from "./hero-model";

const AMOUNT = "rounded-sm font-mono tabular-nums whitespace-nowrap";

@Component({
    selector: "zx-dashboard-balance",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, RingGaugeComponent, ValueFlashDirective],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <section [class]="block" aria-labelledby="dash-hero-title">
            <div class="flex flex-col gap-gutter-md lg:flex-row lg:items-end lg:justify-between lg:gap-gutter-lg">
                <div class="flex min-w-0 flex-col gap-gutter-sm">
                    <p
                        class="m-0 font-label text-label-md uppercase tracking-wider text-on-surface-variant break-words"
                        data-testid="hero-kicker"
                    >
                        {{ date() }}
                        @if (updated(); as time) {
                            ·
                            <span aria-live="polite" data-testid="updated">{{ texts.updatedAt(time) }}</span>
                        }
                        @if (userName(); as name) {
                            · {{ name }}
                        }
                    </p>
                    <h1
                        id="dash-hero-title"
                        class="m-0 font-headline text-display-lg-mobile text-on-surface text-balance md:text-display-lg"
                    >
                        {{ texts.heroTitle }}
                        <span
                            class="w-fit font-mono"
                            [class]="amount + (accounts().assetsInCents < 0 ? ' text-error' : ' text-primary')"
                            [zxValueFlash]="accounts().assetsInCents"
                            data-testid="assets"
                            >{{ accounts().assetsInCents | zxMoney }}</span
                        >
                    </h1>
                    <p
                        class="m-0 font-label text-label-md uppercase tracking-wider text-on-surface-variant"
                        data-testid="hero-total-label"
                    >
                        {{ texts.heroTotalLabel }}
                    </p>
                    <p class="m-0 font-body text-body-md text-on-surface-variant text-pretty">
                        {{ texts.heroSplitIntro }}
                        <span
                            [class]="amount + ' text-on-surface'"
                            [zxValueFlash]="debit()"
                            [zxValueFlashKey]="'balance:DEBIT'"
                            data-testid="type-box-DEBIT"
                            >{{ debit() | zxMoney }}</span
                        >
                        {{ texts.heroSplitDebit }}
                        <span
                            [class]="amount + ' text-on-surface'"
                            [zxValueFlash]="cash()"
                            [zxValueFlashKey]="'balance:CASH'"
                            data-testid="type-box-CASH"
                            >{{ cash() | zxMoney }}</span
                        >
                        {{ texts.heroSplitCash }}
                        {{ texts.heroAfterMonth }}
                        <span
                            [class]="amount + (afterMonth() < 0 ? ' text-error' : ' text-on-surface')"
                            [zxValueFlash]="afterMonth()"
                            data-testid="after-month"
                            >{{ afterMonth() | zxMoney }}</span>.
                    </p>
                </div>
                <div
                    class="grid shrink-0 grid-cols-1 gap-gutter-sm min-[400px]:grid-cols-2 lg:flex lg:flex-wrap lg:items-stretch"
                >
                    <div
                        class="flex min-w-0 flex-col gap-gutter-xs rounded-md px-gutter-md py-gutter-sm"
                        [class]="
                            month().netInCents < 0
                                ? 'bg-error-container text-on-error-container'
                                : 'bg-primary-container text-on-primary-container'
                        "
                    >
                        <span class="font-label text-label-md">{{ texts.netFlow }}</span>
                        <span
                            [class]="amount + ' text-title-lg'"
                            [zxValueFlash]="month().netInCents"
                            data-testid="total-net"
                            >{{ month().netInCents | zxMoney: undefined : "always" }}</span
                        >
                    </div>
                    <div
                        class="flex min-w-0 flex-col gap-gutter-xs rounded-md bg-surface-container px-gutter-md py-gutter-sm text-on-surface"
                        data-testid="type-box-CREDIT"
                    >
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.creditBox }}</span>
                        <span
                            [class]="amount + ' text-title-lg'"
                            [zxValueFlash]="accounts().availableCreditInCents"
                            [zxValueFlashKey]="'balance:CREDIT'"
                            data-testid="credit-available"
                            >{{ accounts().availableCreditInCents | zxMoney }}</span
                        >
                        @if (support(); as credit) {
                            <span
                                class="font-label text-label-sm text-on-surface-variant break-words"
                                data-testid="credit-support"
                            >
                                {{ texts.creditUsedFigure }}
                                <span data-testid="credit-used">{{ credit.usedInCents | zxMoney }}</span>
                                {{ texts.creditOf }}
                                <span data-testid="credit-limit">{{ credit.limitInCents | zxMoney }}</span>
                                @if (credit.percent !== null) {
                                    · <span data-testid="credit-percent">{{ credit.percent }} %</span>
                                }
                            </span>
                        }
                    </div>
                </div>
            </div>

            <div class="flex flex-col gap-gutter-md border-t border-outline-variant pt-gutter-md">
                <div class="flex flex-col gap-gutter-xs">
                    <div
                        class="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface-variant md:flex-row md:items-center md:justify-between md:gap-gutter-md"
                    >
                        <span>{{ texts.spentRatio }}</span>
                        <span class="font-mono tabular-nums text-on-surface md:text-right">
                            <span data-testid="flow-percent">{{ texts.spentPercent(percentText()) }}</span>
                            ·
                            <span data-testid="total-transfer">{{
                                texts.transfers(month().transferCount, transferText())
                            }}</span>
                        </span>
                    </div>
                    <div
                        class="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-container"
                        role="img"
                        [attr.aria-label]="flowAria()"
                        data-testid="spent-bar"
                    >
                        <div
                            class="h-full bg-primary transition-[width] duration-state-change motion-reduce:transition-none"
                            [style.width.%]="100 - bar().spentPercent"
                        ></div>
                        <div
                            class="h-full bg-error transition-[width] duration-state-change motion-reduce:transition-none"
                            [style.width.%]="bar().spentPercent"
                        ></div>
                    </div>
                </div>
                <dl class="m-0 grid grid-cols-1 gap-gutter-md min-[400px]:grid-cols-2 sm:grid-cols-4">
                    <div class="flex min-w-0 flex-col">
                        <dt class="font-label text-label-md text-on-surface-variant">
                            {{ texts.countLabel(incomeLabel, month().incomeCount) }}
                        </dt>
                        <dd
                            class="m-0"
                            [class]="amount + ' text-title-md text-primary'"
                            [zxValueFlash]="month().incomeInCents"
                            data-testid="total-income"
                        >
                            {{ month().incomeInCents | zxMoney: undefined : "always" }}
                        </dd>
                    </div>
                    <div class="flex min-w-0 flex-col">
                        <dt class="font-label text-label-md text-on-surface-variant">
                            {{ texts.countLabel(expenseLabel, month().expenseCount) }}
                        </dt>
                        <dd
                            class="m-0"
                            [class]="amount + ' text-title-md text-error'"
                            [zxValueFlash]="month().expenseInCents"
                            data-testid="total-expense"
                        >
                            {{ expenseSigned() | zxMoney: undefined : "auto" }}
                        </dd>
                    </div>
                    <div class="flex min-w-0 flex-col">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.netWorth }}</dt>
                        <dd
                            class="m-0"
                            [class]="
                                amount +
                                ' text-title-md ' +
                                (accounts().netWorthInCents < 0 ? 'text-error' : 'text-on-surface')
                            "
                            [zxValueFlash]="accounts().netWorthInCents"
                            data-testid="net-worth"
                        >
                            {{ accounts().netWorthInCents | zxMoney }}
                        </dd>
                    </div>
                    <div class="flex min-w-0 flex-col">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.installmentDebt }}</dt>
                        <dd
                            class="m-0"
                            [class]="amount + ' text-title-md text-on-surface'"
                            [zxValueFlash]="accounts().installmentDebtInCents"
                            data-testid="installment-debt"
                        >
                            {{ accounts().installmentDebtInCents | zxMoney }}
                        </dd>
                    </div>
                </dl>
            </div>
        </section>

        <section
            class="grid grid-cols-1 gap-gutter-sm min-[400px]:grid-cols-2 md:hidden"
            [attr.aria-label]="texts.ringsRegion"
            data-testid="balance-rings"
        >
            <div
                class="flex min-w-0 items-center gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md"
                data-testid="credit-ring"
            >
                <zx-ring-gauge [label]="creditAria()" [segments]="creditSegments()" [total]="100" [size]="48">
                    <span class="font-mono text-label-sm tabular-nums">{{ creditPercentText() }}</span>
                </zx-ring-gauge>
                <div class="flex min-w-0 flex-col">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.ringsCredit }}</span>
                    <span
                        class="font-mono text-mono-md tabular-nums whitespace-nowrap"
                        data-testid="credit-ring-amount"
                        >{{ accounts().creditUsedInCents | zxMoney }}</span
                    >
                </div>
            </div>
            <div
                class="flex min-w-0 items-center gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md"
                data-testid="flow-ring"
            >
                <zx-ring-gauge [label]="flowAria()" [segments]="flowSegments()" [total]="100" [size]="48">
                    <span class="font-mono text-label-sm tabular-nums">{{ percentText() }}</span>
                </zx-ring-gauge>
                <div class="flex min-w-0 flex-col">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.ringsFlow }}</span>
                    <span
                        class="font-mono text-mono-md tabular-nums whitespace-nowrap"
                        data-testid="flow-ring-amount"
                        >{{ month().expenseInCents | zxMoney }}</span
                    >
                </div>
            </div>
        </section>
    `,
})
export class DashboardBalanceComponent {
    readonly accounts = input.required<DashboardAccounts>();
    readonly month = input.required<MovementTotals>();
    readonly dueInCents = input.required<number>();
    readonly date = input("");
    readonly updated = input<string | null>(null);
    readonly userName = input("");

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly block = BLOCK;
    protected readonly amount = AMOUNT;
    protected readonly incomeLabel = MOVEMENT_TEXTS.totalsMonthIncome;
    protected readonly expenseLabel = MOVEMENT_TEXTS.totalsMonthExpense;
    protected readonly debit = computed(() => typeBalance(this.accounts(), "DEBIT"));
    protected readonly cash = computed(() => typeBalance(this.accounts(), "CASH"));
    protected readonly afterMonth = computed(() => afterMonthOf(this.accounts().assetsInCents, this.dueInCents()));
    protected readonly support = computed(() => creditSupport(this.accounts()));
    protected readonly bar = computed(() => spentBar(this.month()));
    protected readonly percentText = computed(() => {
        const percent = flowPercent(this.month());
        return percent === null ? "—" : `${String(percent)} %`;
    });
    protected readonly transferText = computed(() => formatMoney(this.month().transferInCents));
    protected readonly expenseSigned = computed(() =>
        this.month().expenseInCents === 0 ? 0 : -this.month().expenseInCents,
    );
    protected readonly creditPercentText = computed(() => {
        const percent = creditPercentOf(this.accounts());
        return percent === null ? "—" : DASHBOARD_TEXTS.ringPercent(percent);
    });
    protected readonly creditSegments = computed(() => creditRingSegments(this.accounts()));
    protected readonly flowSegments = computed(() => flowRingSegments(this.month()));
    protected readonly creditAria = computed(() => {
        const accounts = this.accounts();
        return DASHBOARD_TEXTS.creditAria(
            creditPercentOf(accounts) ?? 0,
            formatMoney(accounts.creditUsedInCents),
            formatMoney(accounts.availableCreditInCents),
            formatMoney(accounts.creditLimitInCents),
        );
    });
    protected readonly flowAria = computed(() => {
        const month = this.month();
        return DASHBOARD_TEXTS.flowAria(
            this.percentText(),
            formatMoney(month.incomeInCents),
            formatMoney(month.expenseInCents),
            formatMoney(month.netInCents),
        );
    });
}
