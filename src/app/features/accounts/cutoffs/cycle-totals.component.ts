import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { CardDirective, MoneyPipe, ValueFlashDirective } from "@app/shared";
import type { CycleTotals } from "./cutoff-model";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

@Component({
    selector: "zx-cycle-totals",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CardDirective, MoneyPipe, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 xl:grid-cols-4"
            [attr.aria-label]="texts.totalsRegion"
        >
            <article zxCard class="flex flex-col gap-gutter-sm">
                <h3 class="font-label text-label-md text-on-surface-variant">{{ texts.totalCharges }}</h3>
                <p
                    class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                    data-testid="total-charges"
                    [zxValueFlash]="totals().chargesInCents"
                    [zxValueFlashKey]="accountId() + ':cycle-charges'"
                >
                    {{ totals().chargesInCents | zxMoney }}
                </p>
                <span class="text-body-md text-on-surface-variant">{{
                    texts.movementsCount(totals().chargesCount)
                }}</span>
            </article>
            <article zxCard class="flex flex-col gap-gutter-sm">
                <h3 class="font-label text-label-md text-on-surface-variant">{{ texts.totalProjected }}</h3>
                <p
                    class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                    data-testid="total-projected"
                    [zxValueFlash]="totals().projectedInCents"
                    [zxValueFlashKey]="accountId() + ':cycle-projected'"
                >
                    {{ totals().projectedInCents | zxMoney }}
                </p>
                <span class="text-body-md text-on-surface-variant">{{
                    texts.elementsCount(totals().projectedCount)
                }}</span>
            </article>
            <article zxCard class="flex flex-col gap-gutter-sm border-primary">
                <h3 class="font-label text-label-md text-on-surface-variant">{{ texts.totalCycle }}</h3>
                <p
                    class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-primary"
                    data-testid="total-cycle"
                    [zxValueFlash]="totals().cycleTotalInCents"
                    [zxValueFlashKey]="accountId() + ':cycle-total'"
                >
                    {{ totals().cycleTotalInCents | zxMoney }}
                </p>
                <span class="text-body-md text-on-surface-variant">{{ texts.totalCycleNote }}</span>
            </article>
            <article zxCard class="flex flex-col gap-gutter-sm">
                <h3 class="font-label text-label-md text-on-surface-variant">{{ texts.totalCredits }}</h3>
                <p
                    class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                    data-testid="total-credits"
                    [zxValueFlash]="totals().creditsInCents"
                    [zxValueFlashKey]="accountId() + ':cycle-credits'"
                >
                    {{ totals().creditsInCents | zxMoney }}
                </p>
                <span class="text-body-md text-on-surface-variant">{{
                    texts.movementsCount(totals().creditsCount)
                }}</span>
                <span class="font-label text-label-md text-on-surface-variant">{{ texts.totalCreditsNote }}</span>
            </article>
        </section>
    `,
})
export class CycleTotalsComponent {
    readonly totals = input.required<CycleTotals>();
    readonly accountId = input.required<string>();

    protected readonly texts = CUTOFF_TEXTS;
}
