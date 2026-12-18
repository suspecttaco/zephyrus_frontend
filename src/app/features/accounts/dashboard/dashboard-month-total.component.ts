import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { CardDirective, MoneyPipe, SplitBarComponent, SplitLegendComponent, ValueFlashDirective } from "@app/shared";
import { splitFill, sumCards } from "../own-vs-owed";
import { monthLabel, type DashboardSummary } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-dashboard-month-total",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CardDirective, MoneyPipe, SplitBarComponent, SplitLegendComponent, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section zxCard class="flex h-full flex-col gap-gutter-md" aria-labelledby="dash-month-title">
            <h2 id="dash-month-title" class="font-label text-label-lg text-on-surface-variant">
                {{ texts.owesMonth }}
            </h2>
            <p
                class="w-fit max-w-full rounded-sm font-headline text-headline-lg tabular-nums break-words text-on-surface"
                [zxValueFlash]="month().totalInCents"
                data-testid="month-total"
            >
                {{ month().totalInCents | zxMoney }}
            </p>
            @if (month().totalInCents === 0) {
                <div
                    class="zx-content-in flex items-start gap-gutter-sm rounded bg-success-container p-gutter-sm text-on-success-container"
                >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">check_circle</span>
                    <div class="flex flex-col">
                        <span class="font-label text-label-lg">{{ texts.nothingDueTitle }}</span>
                        <span class="font-label text-label-md">{{ texts.nothingDueMonth(label()) }}</span>
                    </div>
                </div>
            }
            <dl class="m-0 grid grid-cols-2 gap-gutter-sm">
                <div class="flex flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-sm">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.owesMonthCards }}</dt>
                    <dd
                        class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                        [zxValueFlash]="month().cardsInCents"
                    >
                        {{ month().cardsInCents | zxMoney }}
                    </dd>
                </div>
                <div class="flex flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-sm">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.owesMonthHouseholds }}</dt>
                    <dd
                        class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                        [zxValueFlash]="month().householdsInCents"
                    >
                        {{ month().householdsInCents | zxMoney }}
                    </dd>
                </div>
            </dl>
            <p class="font-label text-label-md text-on-surface-variant">{{ texts.owesMonthNote }}</p>

            @if (yourCards(); as mine) {
                <section
                    class="zx-content-in flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-md"
                    aria-labelledby="dash-your-cards-title"
                    data-testid="your-cards"
                >
                    <h3 id="dash-your-cards-title" class="font-label text-label-lg text-on-surface-variant">
                        {{ texts.yourCardsTitle }}
                    </h3>
                    <dl class="m-0 grid grid-cols-2 gap-gutter-sm">
                        <div class="flex flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-sm">
                            <dt class="font-label text-label-md text-on-surface-variant">{{ texts.yourCardsOwn }}</dt>
                            <dd
                                class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                                data-testid="your-cards-own"
                                [zxValueFlash]="mine.ownInCents"
                                zxValueFlashKey="your-cards:own"
                            >
                                {{ mine.ownInCents | zxMoney }}
                            </dd>
                        </div>
                        <div class="flex flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-sm">
                            <dt class="font-label text-label-md text-on-surface-variant">{{ texts.yourCardsOwed }}</dt>
                            <dd
                                class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                                data-testid="your-cards-owed"
                                [zxValueFlash]="mine.owedInCents"
                                zxValueFlashKey="your-cards:owed"
                            >
                                {{ mine.owedInCents | zxMoney }}
                            </dd>
                        </div>
                    </dl>
                    <zx-split-bar
                        [label]="texts.yourCardsLabel(mine.ownInCents | zxMoney, mine.owedInCents | zxMoney)"
                        [ownPercent]="mine.fill.ownPercent"
                        [owedPercent]="mine.fill.owedPercent"
                    />
                    <zx-split-legend
                        [own]="texts.legendOwn(mine.ownInCents | zxMoney)"
                        [owed]="texts.legendOwed(mine.owedInCents | zxMoney)"
                    />
                </section>
            }

            <div class="mt-auto flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-md">
                <h3 class="font-label text-label-lg text-on-surface-variant">{{ texts.balanceTitle }}</h3>
                <p
                    class="flex w-fit items-center gap-gutter-xs rounded-sm font-headline text-title-lg tabular-nums"
                    [class]="tone()"
                    [zxValueFlash]="net()"
                    data-testid="net"
                >
                    <span class="material-symbols-outlined text-title-lg" aria-hidden="true">{{ icon() }}</span>
                    {{ net() | zxMoney: undefined : "always" }}
                </p>
                <p class="font-label text-label-md text-on-surface-variant">{{ texts.balanceNote }}</p>
            </div>
        </section>
    `,
})
export class DashboardMonthTotalComponent {
    readonly summary = input.required<DashboardSummary>();

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly month = computed(() => this.summary().owes.month);
    protected readonly net = computed(() => this.summary().netInCents);
    protected readonly yourCards = computed(() => {
        const sums = sumCards(this.summary().owes.cards);
        return sums.owedInCents > 0 && sums.debtInCents > 0 ? { ...sums, fill: splitFill(100, sums) } : null;
    });
    protected readonly label = computed(() => monthLabel(this.summary().month));
    protected readonly icon = computed(() =>
        this.net() > 0 ? "trending_up" : this.net() < 0 ? "trending_down" : "trending_flat",
    );
    protected readonly tone = computed(() =>
        this.net() > 0 ? "text-success" : this.net() < 0 ? "text-error" : "text-on-surface",
    );
}
