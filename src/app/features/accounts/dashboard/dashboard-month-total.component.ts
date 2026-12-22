import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DisclosureComponent, MoneyPipe, ValueFlashDirective } from "@app/shared";
import { DashboardOwesInstallmentsComponent } from "./dashboard-owes-installments.component";
import { monthLabel, type DashboardSummary } from "./dashboard-model";
import { BLOCK, BLOCK_TITLE, TEXT_LINK_LARGE } from "./dashboard-styles";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { buildOwesMonth, monthSplit } from "./owes-month";

@Component({
    selector: "zx-dashboard-month-total",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DashboardOwesInstallmentsComponent, DisclosureComponent, MoneyPipe, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section [class]="block" aria-labelledby="dash-month-title">
            <div class="flex items-baseline justify-between gap-gutter-sm md:gap-2">
                <h2 id="dash-month-title" [class]="title">{{ texts.owesMonth }}</h2>
                <p
                    class="m-0 w-fit max-w-full rounded-sm font-mono text-title-lg tabular-nums text-on-surface md:text-xl md:font-medium"
                    [zxValueFlash]="month().totalInCents"
                    data-testid="month-total"
                >
                    {{ month().totalInCents | zxMoney }}
                </p>
            </div>
            @if (month().totalInCents === 0) {
                <div
                    class="zx-content-in flex items-center gap-gutter-sm rounded-md bg-primary-container px-gutter-md py-gutter-sm text-on-primary-container md:gap-2.5 md:px-3.5 md:py-2.5 md:text-primary"
                >
                    <span class="material-symbols-outlined shrink-0 text-[18px]" aria-hidden="true">check_circle</span>
                    <div>
                        <span class="block font-label text-label-lg md:text-xs md:font-semibold">{{
                            texts.nothingDueTitle
                        }}</span>
                        <span class="block font-label text-label-md md:text-[11px] md:font-normal">{{
                            texts.nothingDueMonth(label())
                        }}</span>
                    </div>
                </div>
            }
            <div
                class="flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-sm md:gap-2 md:pt-2 md:text-sm"
            >
                @if (month().installments; as installments) {
                    <zx-dashboard-owes-installments [view]="installments" />
                }
                @if (month().householdsInCents > 0) {
                    <div
                        class="flex items-center justify-between gap-gutter-sm md:gap-2"
                        data-testid="owes-households-line"
                    >
                        <span class="font-body text-body-md font-normal text-on-surface-variant md:text-sm">{{
                            texts.owesMonthHouseholds
                        }}</span>
                        <span
                            class="rounded-sm font-mono text-mono-md tabular-nums whitespace-nowrap text-on-surface md:text-sm md:font-medium"
                            data-testid="owes-households-total"
                            >{{ month().householdsInCents | zxMoney }}</span
                        >
                    </div>
                }
                @if (split().ownShareInCents > 0) {
                    <div class="flex items-center justify-between gap-gutter-sm md:gap-2" data-testid="owes-own-line">
                        <span class="font-body text-body-md font-normal text-on-surface-variant md:text-sm">{{
                            texts.cardOwnShare
                        }}</span>
                        <span
                            class="rounded-sm font-mono text-mono-md tabular-nums whitespace-nowrap text-on-surface md:text-sm md:font-medium"
                            data-testid="owes-own"
                            >{{ split().ownShareInCents | zxMoney }}</span
                        >
                    </div>
                }
                @if (split().owedToMeInCents > 0) {
                    <div class="flex items-center justify-between gap-gutter-sm md:gap-2" data-testid="owes-owed-line">
                        <span class="font-body text-body-md font-normal text-on-surface-variant md:text-sm">{{
                            texts.cardOwed
                        }}</span>
                        <span
                            class="rounded-sm font-mono text-mono-md tabular-nums whitespace-nowrap text-on-surface md:text-sm md:font-medium"
                            data-testid="owes-owed"
                            >{{ split().owedToMeInCents | zxMoney }}</span
                        >
                    </div>
                }
                <div class="flex items-center justify-between gap-gutter-sm md:gap-2">
                    <h3 class="m-0 font-body text-body-md font-normal text-on-surface-variant md:text-sm">
                        {{ texts.balanceTitle }}
                    </h3>
                    <p
                        class="m-0 flex w-fit items-center gap-gutter-xs rounded-sm font-mono text-mono-md tabular-nums whitespace-nowrap md:text-sm md:font-medium"
                        [class]="tone()"
                        [zxValueFlash]="net()"
                        data-testid="net"
                    >
                        {{ net() | zxMoney: undefined : "always" }}
                    </p>
                </div>
            </div>
            <div class="flex items-center justify-between pt-gutter-xs md:pt-1">
                @if (month().installments) {
                    <a
                        [class]="link"
                        routerLink="/movimientos"
                        [queryParams]="{ vista: 'plazos' }"
                        data-testid="view-installments"
                        >{{ texts.installmentsDetail }}</a
                    >
                }
                <zx-disclosure class="ml-auto" [label]="texts.howCalculated">
                    <div
                        class="flex max-w-prose flex-col gap-gutter-xs font-label text-label-md text-on-surface-variant md:text-xs"
                    >
                        <p class="m-0">{{ texts.owesMonthNote }}</p>
                        <p class="m-0">{{ texts.balanceNote }}</p>
                        <p class="m-0" data-testid="after-month-note">{{ texts.afterMonthNote }}</p>
                    </div>
                </zx-disclosure>
            </div>
        </section>
    `,
})
export class DashboardMonthTotalComponent {
    readonly summary = input.required<DashboardSummary>();

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly block = BLOCK;
    protected readonly link = TEXT_LINK_LARGE;
    protected readonly title = BLOCK_TITLE;
    protected readonly month = computed(() => buildOwesMonth(this.summary()));
    protected readonly split = computed(() => monthSplit(this.summary()));
    protected readonly net = computed(() => this.summary().netInCents);
    protected readonly label = computed(() => monthLabel(this.summary().month));
    protected readonly icon = computed(() =>
        this.net() > 0 ? "trending_up" : this.net() < 0 ? "trending_down" : "trending_flat",
    );
    protected readonly tone = computed(() =>
        this.net() > 0 ? "text-success" : this.net() < 0 ? "text-error" : "text-on-surface",
    );
}
