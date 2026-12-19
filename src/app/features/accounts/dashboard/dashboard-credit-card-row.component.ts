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
import { isKnown, owedOf, splitDebt, splitFill, type SplitFill } from "../own-vs-owed";
import { usagePercentOf, type DashboardAccounts, type DashboardCard } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { OwnOwedLegendComponent } from "./own-owed-legend.component";

type AccountItem = DashboardAccounts["items"][number];

const TILE = "min-w-0 rounded border border-outline-variant bg-surface-container-low px-gutter-sm py-gutter-xs";
const LABEL = "m-0 font-label text-label-md text-on-surface-variant";
const VALUE = "m-0 font-mono text-mono-md tabular-nums text-on-surface break-words";
const TEXT = "m-0 font-label text-label-md text-on-surface break-words";
const ACTION = " flex-1 whitespace-nowrap";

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
        class: "zx-up flex h-full flex-col gap-gutter-xs rounded border border-outline-variant p-gutter-sm",
    },
    template: `
        <div class="flex items-start gap-gutter-sm">
            <span
                class="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-surface-container text-on-surface"
                aria-hidden="true"
            >
                <span class="material-symbols-outlined text-title-md">credit_card</span>
            </span>
            <div class="flex min-w-0 flex-1 flex-col">
                <a
                    class="inline-flex min-h-11 min-w-0 items-center rounded font-title text-title-md text-on-surface break-words hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    [routerLink]="['/cuentas', account().id]"
                    >{{ account().name }}</a
                >
                @if (status(); as badge) {
                    <zx-badge class="w-fit" [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                }
            </div>
            <span
                class="w-fit max-w-[45%] shrink-0 rounded-sm py-gutter-xs text-right font-mono text-mono-md tabular-nums text-on-surface break-words"
                [zxValueFlash]="used()"
                [zxValueFlashKey]="account().id + ':used'"
                data-testid="card-used"
                >{{ used() | zxMoney }}</span
            >
        </div>
        <span class="font-label text-label-md text-on-surface-variant">{{ texts.cardCreditUsed }}</span>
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
        <dl class="m-0 grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-gutter-xs" data-testid="card-tiles">
            @if (account().creditLimitInCents; as limit) {
                <div [class]="tile" data-testid="card-available">
                    <dt [class]="label">{{ texts.cardAvailable }}</dt>
                    <dd [class]="value">{{ account().availableCreditInCents ?? 0 | zxMoney }}</dd>
                </div>
                <div [class]="tile" data-testid="card-limit">
                    <dt [class]="label">{{ texts.cardLimit }}</dt>
                    <dd [class]="value">{{ limit | zxMoney }}</dd>
                </div>
            }
            @if (card(); as data) {
                <div [class]="tile">
                    <dt [class]="label">{{ texts.cardTotalDebt }}</dt>
                    <dd [class]="value">{{ data.totalDebtInCents | zxMoney }}</dd>
                </div>
                <div [class]="tile">
                    <dt [class]="label">{{ texts.cardInstallments }}</dt>
                    <dd [class]="value">{{ data.installmentDebtInCents | zxMoney }}</dd>
                </div>
            }
            @if (!inMonth() && pendingLine(); as line) {
                <div [class]="tile + ' col-span-2'" data-testid="card-pending-dates">
                    <dt [class]="label">{{ texts.cardPendingPayment }}</dt>
                    <dd [class]="text">{{ line }}</dd>
                </div>
            }
            <div [class]="tile + ' col-span-2'" data-testid="card-open-dates">
                <dt [class]="label">{{ texts.cardOpenCycle }}</dt>
                <dd [class]="text">{{ openLine() }}</dd>
            </div>
            @if (nobodyOwes()) {
                <div [class]="tile + ' col-span-2'" data-testid="card-nobody-owes">
                    <dd [class]="text">{{ texts.cardNobodyOwes }}</dd>
                </div>
            }
        </dl>
        <div class="mt-auto flex flex-wrap gap-gutter-xs pt-gutter-xs">
            @if (canPay()) {
                <a
                    [class]="payClasses"
                    [routerLink]="['/cortes', account().id, 'pagar']"
                    [queryParams]="{ origen: 'inicio' }"
                    data-testid="card-pay-link"
                    >{{ texts.cardPayLink }}<span class="sr-only"> {{ account().name }}</span></a
                >
            }
            <a [class]="cutoffsClasses" [routerLink]="cutoffsLink()" data-testid="card-cutoffs-link"
                >{{ texts.cardCutoffsLink }}<span class="sr-only"> de {{ account().name }}</span></a
            >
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
    protected readonly tile = TILE;
    protected readonly label = LABEL;
    protected readonly value = VALUE;
    protected readonly text = TEXT;
    protected readonly payClasses = buttonClasses("primary") + ACTION;
    protected readonly cutoffsClasses = buttonClasses("secondary") + ACTION;
    protected readonly used = computed(() => this.account().usedCreditInCents ?? 0);
    protected readonly percent = computed(() => usagePercentOf(this.used(), this.account().creditLimitInCents));
    protected readonly owed = computed(() => owedOf(this.account().owedToMeInCents));
    protected readonly own = computed(() => this.card()?.ownShareInCents ?? this.account().ownShareInCents ?? 0);
    protected readonly canPay = computed(() => this.canWrite() && this.used() > 0);
    protected readonly inMonth = computed(() => (this.card()?.dueThisMonthInCents ?? 0) > 0);
    protected readonly nobodyOwes = computed(() => {
        const owedToMe = this.card()?.owedToMeInCents ?? this.account().owedToMeInCents;
        return isKnown(owedToMe) && owedToMe <= 0;
    });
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
