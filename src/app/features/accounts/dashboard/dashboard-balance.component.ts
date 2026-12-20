import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    buttonClasses,
    CardDirective,
    formatMoney,
    MoneyPipe,
    RingGaugeComponent,
    type RingSegment,
    type RingTone,
    ValueFlashDirective,
} from "@app/shared";
import { ACCOUNT_TYPES, TYPE_ICONS, TYPE_LABELS, type AccountType } from "../account-model";
import type { MovementTotals } from "../movements/movement-model";
import { MOVEMENT_TEXTS } from "../movements/movements-texts";
import type { DashboardAccounts } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

interface TypeBox {
    type: AccountType;
    label: string;
    icon: string;
    cents: number;
    support: string | null;
    tone: string;
}

@Component({
    selector: "zx-dashboard-balance",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CardDirective, MoneyPipe, RingGaugeComponent, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            zxCard
            density="compact"
            class="flex h-full flex-col gap-gutter-md"
            aria-labelledby="dash-balance-title"
        >
            <div class="flex min-w-0 flex-col gap-gutter-md">
                <div class="flex min-w-0 flex-1 flex-col gap-gutter-md">
                    <div class="flex items-start justify-between gap-gutter-md">
                        <div class="flex min-w-0 flex-col">
                            <h2 id="dash-balance-title" class="font-label text-label-lg text-on-surface-variant">
                                {{ texts.totalAvailable }}
                            </h2>
                            <p
                                class="w-fit max-w-full rounded-sm font-headline text-headline-lg tabular-nums break-words"
                                [class]="accounts().assetsInCents < 0 ? 'text-error' : 'text-on-surface'"
                                [zxValueFlash]="accounts().assetsInCents"
                                data-testid="assets"
                            >
                                {{ accounts().assetsInCents | zxMoney }}
                            </p>
                        </div>
                        <a [class]="linkClasses" routerLink="/cuentas">
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true"
                                >arrow_forward</span
                            >
                            {{ texts.manageAccounts }}
                        </a>
                    </div>

                    @if (boxes().length > 0) {
                        <ul role="list" class="m-0 flex list-none gap-gutter-sm p-0" data-testid="type-boxes">
                            @for (box of boxes(); track box.type; let i = $index) {
                                <li
                                    class="zx-item-in flex min-w-0 flex-1 flex-col rounded bg-surface-container-low px-gutter-sm py-gutter-xs"
                                    [style.--zx-index]="i"
                                    [attr.data-testid]="'type-box-' + box.type"
                                >
                                    <span
                                        class="flex items-center gap-gutter-xs font-label text-label-md text-on-surface-variant"
                                    >
                                        <span class="material-symbols-outlined text-body-md" aria-hidden="true">{{
                                            box.icon
                                        }}</span>
                                        {{ box.label }}
                                    </span>
                                    <span
                                        class="w-fit max-w-full rounded-sm font-mono text-mono-md tabular-nums break-words"
                                        [class]="box.tone"
                                        [zxValueFlash]="box.cents"
                                        [zxValueFlashKey]="'balance:' + box.type"
                                    >
                                        {{ box.cents | zxMoney }}
                                    </span>
                                    @if (box.support; as support) {
                                        <span class="font-label text-label-sm text-on-surface-variant break-words">{{
                                            support
                                        }}</span>
                                    }
                                </li>
                            }
                        </ul>
                    }

                    <dl
                        class="m-0 flex flex-wrap items-baseline gap-x-gutter-lg gap-y-gutter-xs font-label text-label-md text-on-surface-variant"
                    >
                        <div class="flex items-baseline gap-gutter-xs">
                            <dt>{{ texts.netWorth }}</dt>
                            <dd
                                class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                                [class]="accounts().netWorthInCents < 0 ? 'text-error' : 'text-on-surface'"
                                [zxValueFlash]="accounts().netWorthInCents"
                                data-testid="net-worth"
                            >
                                {{ accounts().netWorthInCents | zxMoney }}
                            </dd>
                        </div>
                        <div class="flex items-baseline gap-gutter-xs">
                            <dt>{{ texts.installmentDebt }}</dt>
                            <dd
                                class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums text-on-surface"
                                [zxValueFlash]="accounts().installmentDebtInCents"
                                data-testid="installment-debt"
                            >
                                {{ accounts().installmentDebtInCents | zxMoney }}
                            </dd>
                        </div>
                    </dl>
                    <div
                        class="flex flex-wrap items-baseline justify-between gap-x-gutter-md gap-y-gutter-xs rounded border border-dashed border-outline-variant px-gutter-sm py-gutter-xs"
                        data-testid="after-month-box"
                    >
                        <span class="font-label text-label-md text-on-surface-variant">
                            {{ texts.afterMonthTitle }} · {{ texts.orientative }}
                        </span>
                        <span
                            class="w-fit rounded-sm font-mono text-mono-md tabular-nums"
                            [class]="afterMonth() < 0 ? 'text-error' : 'text-on-surface'"
                            [zxValueFlash]="afterMonth()"
                            data-testid="after-month"
                        >
                            {{ afterMonth() | zxMoney }}
                        </span>
                        <span class="basis-full font-label text-label-sm text-on-surface-variant">{{
                            texts.afterMonthNote
                        }}</span>
                    </div>
                </div>
                <div class="grid min-w-0 grid-cols-2 gap-gutter-sm" data-testid="balance-rings">
                    <section
                        class="flex min-w-0 flex-col items-center gap-gutter-xs rounded bg-surface-container-low p-gutter-sm sm:flex-row sm:gap-gutter-md"
                        [attr.aria-label]="texts.flowTitle"
                        data-testid="flow-panel"
                    >
                        <zx-ring-gauge [label]="flowAria()" [segments]="flowSegments()" [total]="100" [size]="76">
                            <span class="flex flex-col items-center leading-none">
                                <span class="font-mono text-mono-md tabular-nums" data-testid="flow-percent">{{
                                    flowPercentText()
                                }}</span>
                                <span class="font-label text-label-sm text-on-surface-variant">{{
                                    texts.flowSpent
                                }}</span>
                            </span>
                        </zx-ring-gauge>
                        <dl
                            class="m-0 grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] gap-x-gutter-sm gap-y-0 font-label text-label-md"
                        >
                            <dt class="col-span-2 text-label-lg text-on-surface">{{ texts.flowTitle }}</dt>
                            @for (metric of flowMetrics(); track metric.id) {
                                <dt class="text-on-surface-variant">{{ metric.label }}</dt>
                                <dd
                                    class="m-0 min-w-0 text-right font-mono text-mono-md tabular-nums break-words"
                                    [class]="metric.tone"
                                    [attr.data-testid]="'total-' + metric.id"
                                >
                                    {{ metric.cents | zxMoney: undefined : metric.sign }}
                                    @if (metric.count !== null) {
                                        <span class="font-label text-label-sm text-on-surface-variant">
                                            · {{ metric.count }}</span
                                        >
                                    }
                                </dd>
                            }
                        </dl>
                    </section>
                    @if (creditPercent() !== null) {
                        <section
                            class="flex min-w-0 flex-col items-center gap-gutter-xs rounded bg-surface-container-low p-gutter-sm sm:flex-row sm:gap-gutter-md"
                            [attr.aria-label]="texts.creditUsage"
                            data-testid="credit-panel"
                        >
                            <zx-ring-gauge
                                [label]="creditAria()"
                                [segments]="creditSegments()"
                                [total]="100"
                                [size]="76"
                            >
                                <span class="flex flex-col items-center leading-none">
                                    <span class="font-mono text-mono-md tabular-nums" data-testid="credit-percent"
                                        >{{ creditPercent() }} %</span
                                    >
                                    <span class="font-label text-label-sm text-on-surface-variant">{{
                                        texts.creditUsedLabel
                                    }}</span>
                                </span>
                            </zx-ring-gauge>
                            <dl
                                class="m-0 grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] gap-x-gutter-sm gap-y-0 font-label text-label-md"
                            >
                                <dt class="col-span-2 text-label-lg text-on-surface">{{ texts.creditUsage }}</dt>
                                <dt class="text-on-surface-variant">{{ texts.creditUsedFigure }}</dt>
                                <dd
                                    class="m-0 min-w-0 text-right font-mono text-mono-md tabular-nums break-words"
                                    data-testid="credit-used"
                                >
                                    {{ accounts().creditUsedInCents | zxMoney }}
                                </dd>
                                <dt class="text-on-surface-variant">{{ texts.creditAvailableFigure }}</dt>
                                <dd
                                    class="m-0 min-w-0 text-right font-mono text-mono-md tabular-nums break-words text-success"
                                    data-testid="credit-available"
                                >
                                    {{ accounts().availableCreditInCents | zxMoney }}
                                </dd>
                                <dt class="text-on-surface-variant">{{ texts.creditLimitFigure }}</dt>
                                <dd
                                    class="m-0 min-w-0 text-right font-mono text-mono-md tabular-nums break-words"
                                    data-testid="credit-limit"
                                >
                                    {{ accounts().creditLimitInCents | zxMoney }}
                                </dd>
                            </dl>
                        </section>
                    }
                </div>
            </div>
        </section>
    `,
})
export class DashboardBalanceComponent {
    readonly accounts = input.required<DashboardAccounts>();
    readonly month = input.required<MovementTotals>();
    readonly dueInCents = input.required<number>();

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly linkClasses = buttonClasses("secondary");
    protected readonly afterMonth = computed(() => this.accounts().assetsInCents - this.dueInCents());
    protected readonly creditPercent = computed(() => {
        const percent = this.accounts().creditUtilizationPercent;
        return percent === null ? null : Math.round(percent);
    });
    protected readonly creditSegments = computed((): RingSegment[] => {
        const percent = this.creditPercent() ?? 0;
        const tone: RingTone = percent >= 90 ? "error" : percent >= 70 ? "warning" : "primary";
        return [{ tone, value: Math.min(percent, 100) }];
    });
    protected readonly creditAria = computed(() => {
        const accounts = this.accounts();
        return DASHBOARD_TEXTS.creditAria(
            this.creditPercent() ?? 0,
            formatMoney(accounts.creditUsedInCents),
            formatMoney(accounts.availableCreditInCents),
            formatMoney(accounts.creditLimitInCents),
        );
    });
    private readonly flowPercent = computed(() => {
        const { incomeInCents, expenseInCents } = this.month();
        return incomeInCents > 0 ? Math.round((expenseInCents / incomeInCents) * 100) : null;
    });
    protected readonly flowPercentText = computed(() => {
        const percent = this.flowPercent();
        return percent === null ? "—" : `${String(percent)} %`;
    });
    protected readonly flowSegments = computed((): RingSegment[] => {
        const percent = this.flowPercent();
        const { expenseInCents } = this.month();
        const filled = percent === null ? (expenseInCents > 0 ? 100 : 0) : Math.min(percent, 100);
        const over = percent === null ? expenseInCents > 0 : percent > 100;
        const tone: RingTone = over ? "error" : (percent ?? 0) >= 80 ? "warning" : "success";
        return [{ tone, value: filled }];
    });
    protected readonly flowAria = computed(() => {
        const month = this.month();
        return DASHBOARD_TEXTS.flowAria(
            this.flowPercentText(),
            formatMoney(month.incomeInCents),
            formatMoney(month.expenseInCents),
            formatMoney(month.netInCents),
        );
    });
    protected readonly flowMetrics = computed(() => {
        const data = this.month();
        return [
            {
                id: "income",
                label: MOVEMENT_TEXTS.totalsMonthIncome,
                cents: data.incomeInCents,
                count: data.incomeCount,
                tone: "text-success",
                sign: "auto" as const,
            },
            {
                id: "expense",
                label: MOVEMENT_TEXTS.totalsMonthExpense,
                cents: data.expenseInCents,
                count: data.expenseCount,
                tone: "text-error",
                sign: "auto" as const,
            },
            {
                id: "net",
                label: MOVEMENT_TEXTS.totalsMonthNet,
                cents: data.netInCents,
                count: null,
                tone: "text-on-surface",
                sign: "always" as const,
            },
            {
                id: "transfer",
                label: MOVEMENT_TEXTS.totalsTransfer,
                cents: data.transferInCents,
                count: data.transferCount,
                tone: "text-on-surface",
                sign: "auto" as const,
            },
        ];
    });
    protected readonly boxes = computed((): TypeBox[] =>
        [...this.accounts().byType]
            .sort((a, b) => ACCOUNT_TYPES.indexOf(a.type) - ACCOUNT_TYPES.indexOf(b.type))
            .map((group) => {
                const credit = group.type === "CREDIT";
                const cents = credit ? this.accounts().availableCreditInCents : group.balanceInCents;
                return {
                    type: group.type,
                    label: credit ? DASHBOARD_TEXTS.creditBox : TYPE_LABELS[group.type],
                    icon: TYPE_ICONS[group.type],
                    cents,
                    support:
                        credit && this.creditPercent() === null
                            ? DASHBOARD_TEXTS.creditBoxSupport(
                                  formatMoney(group.balanceInCents),
                                  formatMoney(this.accounts().creditLimitInCents),
                              )
                            : null,
                    tone: credit ? "text-success" : cents < 0 ? "text-error" : "text-on-surface",
                };
            }),
    );
}
