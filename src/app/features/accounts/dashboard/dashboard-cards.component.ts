import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    CardDirective,
    DatePipe,
    MoneyPipe,
    ProgressBarComponent,
    SplitBarComponent,
    SplitLegendComponent,
    ValueFlashDirective,
    type BadgeTone,
} from "@app/shared";
import { isKnown, owedOf, splitDebt, splitFill, type SplitFill } from "../own-vs-owed";
import { describeDue, usagePercentOf, type DashboardCard, type DueTone } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-dashboard-cards",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BadgeComponent,
        CardDirective,
        DatePipe,
        MoneyPipe,
        ProgressBarComponent,
        RouterLink,
        SplitBarComponent,
        SplitLegendComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section class="flex flex-col gap-gutter-md" aria-labelledby="dash-cards-title">
            <h2 id="dash-cards-title" class="font-title text-title-lg text-on-surface">{{ texts.cardsTitle }}</h2>
            @if (cards().length === 0) {
                <p
                    class="zx-content-in rounded border border-outline-variant bg-surface p-gutter-lg text-body-md text-on-surface-variant"
                >
                    {{ texts.cardsEmpty }}
                </p>
            } @else {
                <ul role="list" class="m-0 grid list-none grid-cols-1 gap-gutter-md p-0">
                    @for (card of cards(); track card.accountId; let i = $index) {
                        <li zxCard class="zx-item-in flex flex-col gap-gutter-md" [style.--zx-index]="stagger(i)">
                            <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                                <h3 class="font-title text-title-md text-on-surface break-words">{{ card.name }}</h3>
                                <zx-badge [tone]="status(card).tone" [icon]="status(card).icon">{{
                                    status(card).text
                                }}</zx-badge>
                            </div>
                            <dl class="m-0 grid grid-cols-2 gap-gutter-md lg:grid-cols-3">
                                <div class="flex min-w-0 flex-col gap-gutter-xs">
                                    <dt class="font-label text-label-md text-on-surface-variant">
                                        {{ texts.cardOwes }}
                                    </dt>
                                    <dd
                                        class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                                        [zxValueFlash]="card.usedCreditInCents"
                                    >
                                        {{ card.usedCreditInCents | zxMoney }}
                                    </dd>
                                </div>
                                @if (card.cutOffDay === null) {
                                    <div class="col-span-2 flex flex-col gap-gutter-xs lg:col-span-2">
                                        <dt class="font-label text-label-md text-on-surface-variant">
                                            {{ texts.cardCutOff }}
                                        </dt>
                                        <dd class="m-0 font-label text-label-lg text-on-surface-variant">
                                            {{ texts.cardNoCutOff }}
                                        </dd>
                                    </div>
                                } @else {
                                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                                        <dt class="font-label text-label-md text-on-surface-variant">
                                            {{ texts.cardPaymentLimit }}
                                        </dt>
                                        <dd class="m-0 flex flex-col font-label text-label-lg text-on-surface">
                                            @if (paymentDate(card); as date) {
                                                <span>{{ date | zxDate: "medium" }}</span>
                                            } @else {
                                                <span>—</span>
                                            }
                                            @if (due(card.daysUntilPaymentDue); as when) {
                                                <span class="text-label-md" [class]="toneClass(when.tone)">{{
                                                    when.text
                                                }}</span>
                                            }
                                        </dd>
                                    </div>
                                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                                        <dt class="font-label text-label-md text-on-surface-variant">
                                            {{ texts.cardCutOff }}
                                        </dt>
                                        <dd class="m-0 flex flex-col font-label text-label-lg text-on-surface">
                                            @if (card.nextCutOffDate; as date) {
                                                <span>{{ date | zxDate: "medium" }}</span>
                                            }
                                            @if (due(card.daysUntilCutOff); as when) {
                                                <span class="text-label-md text-on-surface-variant">{{
                                                    when.text
                                                }}</span>
                                            }
                                        </dd>
                                    </div>
                                }
                                <div class="flex min-w-0 flex-col gap-gutter-xs">
                                    <dt class="font-label text-label-md text-on-surface-variant">
                                        {{ texts.cardInstallments }}
                                    </dt>
                                    <dd class="m-0 font-mono text-mono-md tabular-nums">
                                        {{ card.installmentDebtInCents | zxMoney }}
                                    </dd>
                                </div>
                                <div class="flex min-w-0 flex-col gap-gutter-xs">
                                    <dt class="font-label text-label-md text-on-surface-variant">
                                        {{ texts.cardTotalDebt }}
                                    </dt>
                                    <dd class="m-0 font-mono text-mono-md tabular-nums">
                                        {{ card.totalDebtInCents | zxMoney }}
                                    </dd>
                                </div>
                                <div class="flex min-w-0 flex-col gap-gutter-xs">
                                    <dt class="font-label text-label-md text-on-surface-variant">
                                        {{ texts.cardAvailable }}
                                    </dt>
                                    <dd class="m-0 font-mono text-mono-md tabular-nums text-success">
                                        {{ card.availableCreditInCents | zxMoney }}
                                    </dd>
                                </div>
                                @if (owed(card) > 0) {
                                    <div class="zx-content-in flex min-w-0 flex-col gap-gutter-xs">
                                        <dt class="font-label text-label-md text-on-surface-variant">
                                            {{ texts.cardOwed }}
                                        </dt>
                                        <dd
                                            class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                                            data-testid="card-owed"
                                            [zxValueFlash]="owed(card)"
                                            [zxValueFlashKey]="card.accountId + ':owed'"
                                        >
                                            {{ owed(card) | zxMoney }}
                                        </dd>
                                    </div>
                                    <div class="zx-content-in flex min-w-0 flex-col gap-gutter-xs">
                                        <dt class="font-label text-label-md text-on-surface-variant">
                                            {{ texts.cardOwnShare }}
                                        </dt>
                                        <dd
                                            class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                                            data-testid="card-own"
                                            [zxValueFlash]="own(card)"
                                            [zxValueFlashKey]="card.accountId + ':own'"
                                        >
                                            {{ own(card) | zxMoney }}
                                        </dd>
                                    </div>
                                }
                            </dl>
                            @if (percent(card) !== null) {
                                @if (fill(card); as split) {
                                    <zx-split-bar
                                        [label]="texts.splitLabel(own(card) | zxMoney, owed(card) | zxMoney)"
                                        [ownPercent]="split.ownPercent"
                                        [owedPercent]="split.owedPercent"
                                    />
                                    <zx-split-legend
                                        [own]="texts.legendOwn(own(card) | zxMoney)"
                                        [owed]="texts.legendOwed(owed(card) | zxMoney)"
                                    />
                                } @else {
                                    <zx-progress-bar
                                        [label]="texts.cardUsage(percent(card) ?? 0)"
                                        [value]="percent(card) ?? 0"
                                    />
                                }
                            }
                            @if (nobodyOwes(card)) {
                                <p
                                    class="zx-content-in m-0 font-label text-label-md text-on-surface-variant"
                                    data-testid="card-nobody-owes"
                                >
                                    {{ texts.cardNobodyOwes }}
                                </p>
                            }
                            <div
                                class="flex flex-wrap items-center gap-gutter-md border-t border-outline-variant pt-gutter-sm"
                            >
                                <a
                                    [class]="linkClasses"
                                    [routerLink]="cutoffsLink(card)"
                                    data-testid="card-cutoffs-link"
                                    >{{ texts.cardCutoffsLink }}<span class="sr-only"> de {{ card.name }}</span></a
                                >
                                @if (canWrite() && card.usedCreditInCents > 0) {
                                    <a
                                        [class]="linkClasses"
                                        [routerLink]="['/cortes', card.accountId, 'pagar']"
                                        [queryParams]="{ origen: 'inicio' }"
                                        data-testid="card-pay-link"
                                        >{{ texts.cardPayLink }}<span class="sr-only"> {{ card.name }}</span></a
                                    >
                                }
                            </div>
                        </li>
                    }
                </ul>
            }
        </section>
    `,
})
export class DashboardCardsComponent {
    readonly cards = input.required<readonly DashboardCard[]>();
    readonly canWrite = input(false);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly linkClasses =
        "inline-flex min-h-11 items-center rounded font-label text-label-md text-primary hover:underline " +
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

    protected cutoffsLink(card: DashboardCard): readonly string[] {
        return card.cutOffDay === null ? ["/cortes"] : ["/cortes", card.accountId];
    }

    protected status(card: DashboardCard): { text: string; tone: BadgeTone; icon: string } {
        if (card.dueThisMonthInCents > 0) {
            return { text: DASHBOARD_TEXTS.cardDueThisMonth, tone: "warning", icon: "event_upcoming" };
        }
        return card.usedCreditInCents > 0
            ? { text: DASHBOARD_TEXTS.cardOutsideMonth, tone: "neutral", icon: "event" }
            : { text: DASHBOARD_TEXTS.cardNoBalance, tone: "success", icon: "check_circle" };
    }

    protected paymentDate(card: DashboardCard): string | null {
        return card.currentPaymentDueDate ?? card.nextPaymentDueDate;
    }

    protected due(days: number | null) {
        return describeDue(days);
    }

    protected toneClass(tone: DueTone): string {
        return tone === "error"
            ? "text-error"
            : tone === "warning"
              ? "text-on-warning-container"
              : "text-on-surface-variant";
    }

    protected percent(card: DashboardCard): number | null {
        return usagePercentOf(card.usedCreditInCents, card.creditLimitInCents);
    }

    protected owed(card: DashboardCard): number {
        return owedOf(card.owedToMeInCents);
    }

    protected own(card: DashboardCard): number {
        return card.ownShareInCents;
    }

    protected nobodyOwes(card: DashboardCard): boolean {
        return isKnown(card.owedToMeInCents) && card.owedToMeInCents <= 0;
    }

    protected fill(card: DashboardCard): SplitFill | null {
        const used = this.percent(card);
        const split = splitDebt(card.totalDebtInCents, card.ownShareInCents, card.owedToMeInCents);
        return used === null || split === null ? null : splitFill(used, split);
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
