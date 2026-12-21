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
    flowPercent,
    flowRingSegments,
    spentBar,
    typeBalance,
} from "./hero-model";

const AMOUNT = "rounded-sm font-mono tabular-nums whitespace-nowrap";
// Red de seguridad: solo un importe de más de 13 caracteres parte por dígitos en móvil en vez de ensanchar la página.
const LONG_AMOUNT = 13;
const WRAP_AMOUNT = " max-md:whitespace-normal max-md:break-all";

@Component({
    selector: "zx-dashboard-balance",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, RingGaugeComponent, ValueFlashDirective],
    host: { class: "flex flex-col gap-gutter-lg md:gap-7" },
    template: `
        <section [class]="block" aria-labelledby="dash-hero-title">
            <div class="flex flex-col gap-gutter-md md:gap-6 xl:flex-row xl:items-end xl:justify-between">
                <div class="flex min-w-0 flex-col gap-gutter-xs md:gap-2">
                    <p
                        class="m-0 font-label text-label-md uppercase tracking-wider md:text-xs md:tracking-widest text-on-surface-variant break-words"
                        data-testid="hero-kicker"
                    >
                        {{ date() }}
                        @if (updated(); as time) {
                            ·
                            <span aria-live="polite" data-testid="updated"
                                ><span class="hidden md:inline">{{ texts.updatedPrefix }} </span>{{ time }}</span
                            >
                        }
                        @if (userName(); as name) {
                            · {{ name }}
                        }
                    </p>
                    <h1
                        id="dash-hero-title"
                        class="m-0 font-headline text-display-lg-mobile text-on-surface text-balance sm:text-4xl sm:font-medium sm:leading-tight sm:tracking-normal"
                    >
                        {{ texts.heroTitle }}
                        <span
                            class="w-fit sm:font-medium"
                            [class]="amount + wrap() + (accounts().assetsInCents < 0 ? ' text-error' : ' text-primary')"
                            [zxValueFlash]="accounts().assetsInCents"
                            data-testid="assets"
                            >{{ accounts().assetsInCents | zxMoney }}</span
                        >
                    </h1>
                    <p class="m-0 font-body text-body-md text-on-surface-variant text-pretty md:text-sm">
                        {{ texts.heroSplitIntro }}
                        <span
                            [class]="amount + wrap() + ' text-on-surface'"
                            [zxValueFlash]="debit()"
                            [zxValueFlashKey]="'balance:DEBIT'"
                            data-testid="type-box-DEBIT"
                            >{{ debit() | zxMoney }}</span
                        >
                        {{ texts.heroSplitDebit }}
                        <span
                            [class]="amount + wrap() + ' text-on-surface'"
                            [zxValueFlash]="cash()"
                            [zxValueFlashKey]="'balance:CASH'"
                            data-testid="type-box-CASH"
                            >{{ cash() | zxMoney }}</span
                        >
                        {{ texts.heroSplitCash }}
                        {{ texts.heroAfterMonth }}
                        <span
                            [class]="amount + wrap() + (afterMonth() < 0 ? ' text-error' : ' text-on-surface')"
                            [zxValueFlash]="afterMonth()"
                            data-testid="after-month"
                            >{{ afterMonth() | zxMoney }}</span>.
                    </p>
                </div>
                <div class="grid shrink-0 grid-cols-2 gap-gutter-sm md:gap-3 xl:flex xl:flex-wrap xl:items-center">
                    <div
                        class="flex min-w-0 flex-col gap-gutter-xs rounded-md p-gutter-md md:gap-0 md:px-4 md:py-3"
                        [class]="
                            month().netInCents < 0
                                ? 'bg-error-container text-on-error-container'
                                : 'bg-primary-container text-on-primary-container'
                        "
                    >
                        <span class="font-label text-label-md md:text-xs md:font-medium">{{ texts.netFlow }}</span>
                        <span
                            [class]="amount + wrap() + ' text-title-lg font-semibold md:text-lg md:font-medium'"
                            [zxValueFlash]="month().netInCents"
                            data-testid="total-net"
                            >{{ month().netInCents | zxMoney: undefined : "always" }}</span
                        >
                    </div>
                    <div
                        class="flex min-w-0 flex-col gap-gutter-xs rounded-md bg-surface-container p-gutter-md text-on-surface md:gap-0 md:px-4 md:py-3"
                        data-testid="type-box-CREDIT"
                    >
                        <span class="font-label text-label-md text-on-surface-variant md:text-xs md:font-medium">{{
                            texts.creditBox
                        }}</span>
                        <span
                            [class]="amount + wrap() + ' text-title-lg font-semibold md:text-lg md:font-medium'"
                            [zxValueFlash]="accounts().availableCreditInCents"
                            [zxValueFlashKey]="'balance:CREDIT'"
                            data-testid="credit-available"
                            >{{ accounts().availableCreditInCents | zxMoney }}</span
                        >
                    </div>
                </div>
            </div>

            <div class="flex flex-col gap-gutter-md border-t border-outline-variant pt-gutter-md md:gap-4 md:pt-5">
                <div class="flex flex-col gap-gutter-xs md:grid md:grid-cols-[1fr_auto_auto] md:gap-x-1.5 md:gap-y-1.5">
                    <div
                        class="flex items-center justify-between gap-gutter-sm font-label text-label-md text-on-surface-variant md:contents md:text-xs md:font-normal"
                    >
                        <span class="md:hidden">{{ texts.spentRatioShort }}</span>
                        <span class="hidden md:inline">{{ texts.spentRatio }}</span>
                        <span
                            class="font-mono tabular-nums whitespace-nowrap text-on-surface md:text-right"
                            data-testid="flow-percent"
                            >{{ texts.spentPercent(percentText()) }}</span
                        >
                    </div>
                    <div
                        class="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-container md:col-span-3 md:row-start-2 md:h-2"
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
                    <span
                        class="font-mono text-label-sm tabular-nums text-on-surface-variant md:col-start-3 md:row-start-1 md:text-xs md:font-normal md:text-on-surface md:before:mr-1.5 md:before:content-['·']"
                        data-testid="total-transfer"
                        >{{ texts.transfers(month().transferCount, transferText()) }}</span
                    >
                </div>
                <dl class="m-0 grid grid-cols-2 gap-gutter-md sm:grid-cols-4 md:gap-4">
                    <div class="flex min-w-0 flex-col">
                        <dt class="font-label text-label-md text-on-surface-variant md:text-xs md:font-normal">
                            {{ texts.countLabel(incomeLabel, month().incomeCount) }}
                        </dt>
                        <dd
                            class="m-0 max-md:mt-0.5"
                            [class]="amount + wrap() + ' text-title-md text-primary md:text-base md:font-medium'"
                            [zxValueFlash]="month().incomeInCents"
                            data-testid="total-income"
                        >
                            {{ month().incomeInCents | zxMoney: undefined : "always" }}
                        </dd>
                    </div>
                    <div class="flex min-w-0 flex-col">
                        <dt class="font-label text-label-md text-on-surface-variant md:text-xs md:font-normal">
                            {{ texts.countLabel(expenseLabel, month().expenseCount) }}
                        </dt>
                        <dd
                            class="m-0 max-md:mt-0.5"
                            [class]="amount + wrap() + ' text-title-md text-error md:text-base md:font-medium'"
                            [zxValueFlash]="month().expenseInCents"
                            data-testid="total-expense"
                        >
                            {{ expenseSigned() | zxMoney: undefined : "auto" }}
                        </dd>
                    </div>
                    <div class="flex min-w-0 flex-col">
                        <dt class="font-label text-label-md text-on-surface-variant md:text-xs md:font-normal">
                            {{ texts.netWorth }}
                        </dt>
                        <dd
                            class="m-0 max-md:mt-0.5"
                            [class]="
                                amount +
                                wrap() +
                                ' text-title-md md:text-base md:font-medium ' +
                                (accounts().netWorthInCents < 0 ? 'text-error' : 'text-on-surface')
                            "
                            [zxValueFlash]="accounts().netWorthInCents"
                            data-testid="net-worth"
                        >
                            {{ accounts().netWorthInCents | zxMoney }}
                        </dd>
                    </div>
                    <div class="flex min-w-0 flex-col">
                        <dt class="font-label text-label-md text-on-surface-variant md:text-xs md:font-normal">
                            {{ texts.installmentDebt }}
                        </dt>
                        <dd
                            class="m-0 max-md:mt-0.5"
                            [class]="amount + wrap() + ' text-title-md text-on-surface md:text-base md:font-medium'"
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
            class="grid grid-cols-2 gap-gutter-sm md:hidden"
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
                        [class]="wrap()"
                        data-testid="credit-ring-amount"
                        >{{ creditDebt() | zxMoney }}</span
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
                        [class]="wrap()"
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
    protected readonly wrap = computed(() => {
        const accounts = this.accounts();
        const month = this.month();
        const cents = [
            accounts.assetsInCents,
            accounts.availableCreditInCents,
            accounts.netWorthInCents,
            accounts.installmentDebtInCents,
            this.debit(),
            this.cash(),
            this.afterMonth(),
            this.creditDebt(),
            month.netInCents,
            month.incomeInCents,
            month.expenseInCents,
        ];
        return cents.some((value) => formatMoney(value).length > LONG_AMOUNT) ? WRAP_AMOUNT : "";
    });
    protected readonly incomeLabel = MOVEMENT_TEXTS.totalsMonthIncome;
    protected readonly expenseLabel = MOVEMENT_TEXTS.totalsMonthExpense;
    protected readonly debit = computed(() => typeBalance(this.accounts(), "DEBIT"));
    protected readonly cash = computed(() => typeBalance(this.accounts(), "CASH"));
    protected readonly afterMonth = computed(() => afterMonthOf(this.accounts().assetsInCents, this.dueInCents()));
    protected readonly bar = computed(() => spentBar(this.month()));
    protected readonly percentText = computed(() => {
        const percent = flowPercent(this.month());
        return percent === null ? "—" : `${String(percent)}%`;
    });
    protected readonly transferText = computed(() => formatMoney(this.month().transferInCents));
    protected readonly expenseSigned = computed(() =>
        this.month().expenseInCents === 0 ? 0 : -this.month().expenseInCents,
    );
    protected readonly creditPercentText = computed(() => {
        const percent = creditPercentOf(this.accounts());
        return percent === null ? "—" : DASHBOARD_TEXTS.ringPercent(percent);
    });
    protected readonly creditDebt = computed(
        () => this.accounts().creditUsedInCents + this.accounts().installmentDebtInCents,
    );
    protected readonly creditSegments = computed(() => creditRingSegments(this.accounts()));
    protected readonly flowSegments = computed(() => flowRingSegments(this.month()));
    protected readonly creditAria = computed(() => {
        const accounts = this.accounts();
        return DASHBOARD_TEXTS.creditAria(
            creditPercentOf(accounts) ?? 0,
            formatMoney(this.creditDebt()),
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
