import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { DisclosureComponent, MoneyPipe, ValueFlashDirective } from "@app/shared";
import { DashboardOwesCardsComponent } from "./dashboard-owes-cards.component";
import { DashboardOwesHouseholdsComponent } from "./dashboard-owes-households.component";
import { DashboardOwesInstallmentsComponent } from "./dashboard-owes-installments.component";
import { monthLabel, type DashboardSummary } from "./dashboard-model";
import { BLOCK, BLOCK_TITLE } from "./dashboard-styles";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { buildOwesMonth } from "./owes-month";

@Component({
    selector: "zx-dashboard-month-total",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DashboardOwesCardsComponent,
        DashboardOwesHouseholdsComponent,
        DashboardOwesInstallmentsComponent,
        DisclosureComponent,
        MoneyPipe,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section [class]="block" aria-labelledby="dash-month-title">
            <div class="flex items-baseline justify-between gap-gutter-md">
                <h2 id="dash-month-title" [class]="title">{{ texts.owesMonth }}</h2>
                <p
                    class="m-0 w-fit max-w-full rounded-sm font-mono text-title-lg tabular-nums break-words text-on-surface"
                    [zxValueFlash]="month().totalInCents"
                    data-testid="month-total"
                >
                    {{ month().totalInCents | zxMoney }}
                </p>
            </div>
            @if (month().totalInCents === 0) {
                <div
                    class="zx-content-in flex items-start gap-gutter-sm rounded-md bg-primary-container px-gutter-md py-gutter-sm text-on-primary-container"
                >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">check_circle</span>
                    <div class="flex flex-col">
                        <span class="font-label text-label-lg">{{ texts.nothingDueTitle }}</span>
                        <span class="font-label text-label-md">{{ texts.nothingDueMonth(label()) }}</span>
                    </div>
                </div>
            } @else {
                <zx-dashboard-owes-cards
                    [rows]="month().cards"
                    [subtotal]="month().cardsInCents"
                    [outside]="month().outsideMonthCards"
                />
                <zx-dashboard-owes-households
                    [rows]="month().households"
                    [subtotal]="month().householdsInCents"
                    [truncated]="month().householdsTruncated"
                    [persons]="month().persons"
                />
            }
            @if (month().installments; as installments) {
                <zx-dashboard-owes-installments [view]="installments" />
            }
            <div class="flex items-center justify-between gap-gutter-sm border-t border-outline-variant pt-gutter-md">
                <h3 class="font-label text-label-lg text-on-surface-variant">{{ texts.balanceTitle }}</h3>
                <p
                    class="m-0 flex w-fit items-center gap-gutter-xs rounded-sm font-mono text-mono-md tabular-nums"
                    [class]="tone()"
                    [zxValueFlash]="net()"
                    data-testid="net"
                >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">{{ icon() }}</span>
                    {{ net() | zxMoney: undefined : "always" }}
                </p>
            </div>
            <zx-disclosure [label]="texts.howCalculated">
                <div class="flex max-w-prose flex-col gap-gutter-xs font-label text-label-md text-on-surface-variant">
                    <p class="m-0">{{ texts.owesMonthNote }}</p>
                    <p class="m-0">{{ texts.balanceNote }}</p>
                    <p class="m-0">{{ texts.owesNote }}</p>
                    <p class="m-0" data-testid="after-month-note">{{ texts.afterMonthNote }}</p>
                </div>
            </zx-disclosure>
        </section>
    `,
})
export class DashboardMonthTotalComponent {
    readonly summary = input.required<DashboardSummary>();

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly block = BLOCK;
    protected readonly title = BLOCK_TITLE;
    protected readonly month = computed(() => buildOwesMonth(this.summary()));
    protected readonly net = computed(() => this.summary().netInCents);
    protected readonly label = computed(() => monthLabel(this.summary().month));
    protected readonly icon = computed(() =>
        this.net() > 0 ? "trending_up" : this.net() < 0 ? "trending_down" : "trending_flat",
    );
    protected readonly tone = computed(() =>
        this.net() > 0 ? "text-success" : this.net() < 0 ? "text-error" : "text-on-surface",
    );
}
