import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    formatDate,
    formatMoney,
    modalLink,
    NOW,
    ProgressBarComponent,
    SplitBarComponent,
    TIME_ZONE,
    ValueFlashDirective,
} from "@app/shared";
import { injectIsPhone } from "../../../shared/layout/phone-query";
import { CARD_DATE_TEXTS } from "../card-dates-texts";
import { cardDates } from "../card-dates";
import { owedOf } from "../own-vs-owed";
import { owesStatement } from "../statement-payable";
import { usagePercentOf, type DashboardAccounts, type DashboardCard } from "./dashboard-model";
import { PILL_CARD_FILLED, PILL_CARD_OUTLINED } from "./dashboard-styles";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { OwnOwedLegendComponent } from "./own-owed-legend.component";

type AccountItem = DashboardAccounts["items"][number];

@Component({
    selector: "zx-dashboard-credit-card-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [OwnOwedLegendComponent, ProgressBarComponent, RouterLink, SplitBarComponent, ValueFlashDirective],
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
                    <span>{{ openLine().cutOff }}</span>
                    @if (openLine().due; as due) {
                        <span class="hidden md:inline" data-testid="card-open-due">{{ due }}</span>
                    }
                </span>
            </div>
            @if (canPay()) {
                <a
                    class="shrink-0"
                    [class]="payClasses"
                    [routerLink]="payLink()"
                    [relativeTo]="null"
                    queryParamsHandling="preserve"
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
        @if (debt() > 0) {
            @if (percent() !== null) {
                @if (split(); as parts) {
                    <zx-split-bar
                        class="h-2! md:h-2.5!"
                        [variant]="barVariant()"
                        [label]="texts.splitLabel3(money(parts.own), money(parts.owed), money(parts.reserved))"
                        [ownPercent]="parts.ownPercent"
                        [owedPercent]="parts.owedPercent"
                        [reservedPercent]="parts.reservedPercent"
                    />
                    <zx-own-owed-legend
                        [own]="parts.own"
                        [owed]="parts.owed"
                        [reserved]="parts.reserved"
                        ownTestId="card-own"
                        owedTestId="card-owed"
                        reservedTestId="card-reserved"
                        [ownKey]="account().id + ':own'"
                        [owedKey]="account().id + ':owed'"
                        [reservedKey]="account().id + ':reserved'"
                    />
                } @else {
                    <zx-progress-bar
                        class="h-2! md:h-2.5!"
                        [variant]="barVariant()"
                        [label]="texts.cardUsage(percent() ?? 0)"
                        [value]="percent() ?? 0"
                    />
                }
            }
            <div
                class="flex items-center justify-between gap-gutter-sm font-mono text-label-md tabular-nums md:flex-wrap md:gap-x-2 md:gap-y-gutter-xs md:text-xs"
            >
                <span class="min-w-0 break-words text-on-surface-variant md:font-sans">
                    {{ texts.cardDebt }}
                    <span
                        class="rounded-sm"
                        [zxValueFlash]="debt()"
                        [zxValueFlashKey]="account().id + ':used'"
                        data-testid="card-used"
                        >{{ debtText() }}</span
                    >
                    @if (account().creditLimitInCents; as limit) {
                        / <span data-testid="card-limit">{{ limitText() }}</span>
                    }
                    @if (percent() !== null) {
                        ({{ percent() }}%)
                    }
                </span>
                @if (account().creditLimitInCents !== null) {
                    <span
                        class="shrink-0 whitespace-nowrap md:font-medium"
                        [class]="percent() !== null && (percent() ?? 0) >= 90 ? 'text-warning' : 'text-primary'"
                        data-testid="card-available"
                        >{{ texts.cardAvailableShort(money(account().availableCreditInCents)) }}</span
                    >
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
    private readonly phone = injectIsPhone();
    // El mockup móvil escribe la deuda y el límite en pesos enteros; el disponible conserva los centavos.
    protected readonly debtText = computed(() => this.moneyText(this.debt()));
    protected readonly limitText = computed(() => this.moneyText(this.account().creditLimitInCents ?? 0));
    protected readonly used = computed(() => this.account().usedCreditInCents ?? 0);
    protected readonly debt = computed(() => {
        const card = this.card();
        if (card !== null) {
            return card.totalDebtInCents;
        }
        const { creditLimitInCents: limit, availableCreditInCents: available } = this.account();
        return limit !== null && available !== null ? Math.max(0, limit - available) : this.used();
    });
    protected readonly percent = computed(() => {
        const percent = usagePercentOf(this.debt(), this.account().creditLimitInCents);
        return percent === null ? null : Math.min(100, percent);
    });
    // Reparto secuencial para que los tres tramos sumen siempre la deuda total: lo que te deben, la reserva y el resto es tuyo.
    protected readonly split = computed(() => {
        const total = this.debt();
        const percent = this.percent();
        const owed = Math.min(owedOf(this.card()?.owedToMeInCents ?? this.account().owedToMeInCents), total);
        const rest = total - owed;
        const reserved = Math.min(Math.max(0, total - this.used()), rest);
        const own = rest - reserved;
        if (percent === null || total <= 0 || (owed === 0 && reserved === 0)) {
            return null;
        }
        const share = (part: number) => Math.round(((percent * part) / total) * 100) / 100;
        return {
            own,
            owed,
            reserved,
            ownPercent: share(own),
            owedPercent: share(owed),
            reservedPercent: share(reserved),
        };
    });
    protected readonly barVariant = computed(() => ((this.percent() ?? 0) >= 90 ? "warning" : "normal"));
    protected readonly canPay = computed(
        () => this.canWrite() && (owesStatement(this.card()) === true || this.used() > 0),
    );
    protected readonly payLink = computed(() => modalLink("tarjeta", this.account().id, "pagar"));
    protected readonly dates = computed(() => {
        const data = this.card();
        return data === null ? null : cardDates(data, this.today());
    });
    // En móvil el mockup solo trae el corte; el pago se suma desde 768 px.
    protected readonly openLine = computed((): { cutOff: string; due: string | null } => {
        const open = this.dates()?.open;
        return open
            ? {
                  cutOff: DASHBOARD_TEXTS.cardCutOff(this.day(open.cutOff)),
                  due: DASHBOARD_TEXTS.cardDueSuffix(this.day(open.dueDate)),
              }
            : { cutOff: CARD_DATE_TEXTS.noCutOff, due: null };
    });
    protected readonly limitLine = computed(() =>
        this.debt() === 0 && this.account().creditLimitInCents !== null
            ? DASHBOARD_TEXTS.cardLimitLine(formatMoney(this.account().creditLimitInCents ?? 0))
            : null,
    );
    protected readonly cutoffsLink = computed(() =>
        this.card() === null || this.card()?.cutOffDay === null ? ["/cortes"] : ["/cuentas", this.account().id],
    );
    protected readonly status = computed((): { text: string } | null => {
        const data = this.card();
        if (data === null) {
            return null;
        }
        return this.debt() > 0 ? null : { text: DASHBOARD_TEXTS.cardNoBalance };
    });

    protected money(cents: number | null): string {
        return formatMoney(cents ?? 0);
    }

    private day(iso: string): string {
        return formatDate(iso, { now: this.now(), timeZone: this.timeZone }, "day");
    }

    private moneyText(cents: number): string {
        const text = formatMoney(cents);
        return this.phone() && cents % 100 === 0 ? text.replace(/\.00$/, "") : text;
    }
}
