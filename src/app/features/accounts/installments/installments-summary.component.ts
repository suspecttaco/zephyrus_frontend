import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { formatDate, formatMoney, MoneyPipe, NOW, TIME_ZONE, ValueFlashDirective } from "@app/shared";
import type { InstallmentsSummaryView } from "./installments-summary";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const TILE = "flex h-full min-w-0 flex-col gap-gutter-xs rounded-md p-gutter-md";
const NEUTRAL = `${TILE} border border-outline-variant bg-surface-container-low`;

@Component({
    selector: "zx-installments-summary",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, ValueFlashDirective],
    host: { class: "block" },
    template: `
        @if (summary(); as data) {
            <section
                class="grid grid-cols-1 items-stretch gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:grid-cols-2 lg:grid-cols-4"
                [attr.aria-label]="texts.allRegion"
            >
                <div [class]="neutral" data-testid="plans-debt">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.allTotalDebt }}</span>
                    <span
                        class="w-fit max-w-full rounded-sm font-mono text-headline-md tabular-nums text-error"
                        [zxValueFlash]="data.totalDebtInCents"
                        >{{ data.totalDebtInCents | zxMoney }}</span
                    >
                    <span class="font-label text-label-sm text-on-surface-variant tabular-nums">{{
                        texts.allActiveCards(data.activeCards)
                    }}</span>
                </div>
                <div [class]="neutral" data-testid="plans-month">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.allMonthTitle }}</span>
                    <span
                        class="w-fit max-w-full rounded-sm font-mono text-headline-md tabular-nums text-on-surface"
                        [zxValueFlash]="data.monthDueInCents"
                        >{{ data.monthDueInCents | zxMoney }}</span
                    >
                    <span class="font-label text-label-sm text-on-surface-variant tabular-nums">{{
                        texts.allMonthPlans(data.monthPlans)
                    }}</span>
                </div>
                <div [class]="neutral" data-testid="plans-next">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.allNextTitle }}</span>
                    @if (next(); as charge) {
                        <div class="flex flex-wrap items-center gap-gutter-sm">
                            <span class="font-headline text-headline-md tabular-nums text-on-surface">{{
                                charge.date
                            }}</span>
                            <span
                                class="inline-flex items-center gap-gutter-xs rounded-full bg-surface-container px-gutter-sm py-gutter-xs font-label text-label-sm text-on-surface-variant tabular-nums"
                            >
                                <span class="material-symbols-outlined text-[14px]" aria-hidden="true"
                                    >credit_card</span
                                >
                                {{ charge.card }}
                            </span>
                        </div>
                        <span class="font-label text-label-sm text-on-surface-variant tabular-nums">{{
                            charge.line
                        }}</span>
                    } @else {
                        <span class="font-headline text-headline-md text-on-surface-variant">{{
                            texts.allNoNextCharge
                        }}</span>
                    }
                </div>
                <div [class]="highlighted" data-testid="plans-progress">
                    <span class="font-label text-label-md text-on-primary-container">{{ texts.allProgressTitle }}</span>
                    <span
                        class="w-fit max-w-full rounded-sm font-mono text-headline-md tabular-nums text-on-primary-container"
                        [zxValueFlash]="data.coveredInstallments"
                        >{{ texts.allProgressValue(data.coveredInstallments, data.totalInstallments) }}</span
                    >
                    <span class="font-label text-label-sm text-on-primary-container tabular-nums">{{
                        texts.allProgressNote
                    }}</span>
                </div>
            </section>
        }
    `,
})
export class InstallmentsSummaryComponent {
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly summary = input<InstallmentsSummaryView | null>(null);

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly neutral = NEUTRAL;
    protected readonly highlighted = `${TILE} bg-primary-container`;
    protected readonly next = computed(() => {
        const data = this.summary();
        if (data?.nextCharge == null) {
            return null;
        }
        const following = data.followingCharge;
        const short = (date: string) => formatDate(date, { now: this.now(), timeZone: this.timeZone }, "short");
        return {
            date: short(data.nextCharge.date),
            card: data.nextCharge.accountName,
            line: INSTALLMENT_TEXTS.allNextLine(
                formatMoney(data.nextCharge.amountInCents),
                following === null
                    ? null
                    : { date: short(following.date), amount: formatMoney(following.amountInCents) },
            ),
        };
    });
}
