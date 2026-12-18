import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { CardDirective, MoneyPipe, ValueFlashDirective } from "@app/shared";
import { isKnown, owedOf } from "../own-vs-owed";
import type { CycleStatus, CycleTotals } from "./cutoff-model";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

@Component({
    selector: "zx-cycle-totals",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CardDirective, MoneyPipe, ValueFlashDirective],
    host: { class: "flex flex-col gap-gutter-md" },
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
        @if (owed() > 0) {
            <section
                zxCard
                class="zx-content-in flex flex-col gap-gutter-md"
                aria-labelledby="cycle-owed-title"
                data-testid="cycle-owed"
            >
                <h3 id="cycle-owed-title" class="font-label text-label-md text-on-surface-variant">
                    {{ closed() ? texts.owedCycleClosed : texts.owedCycle }}
                </h3>
                <p
                    class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                    data-testid="total-owed"
                    [zxValueFlash]="owed()"
                    [zxValueFlashKey]="accountId() + ':cycle-owed'"
                >
                    {{ owed() | zxMoney }}
                </p>
                <dl class="m-0 grid grid-cols-1 gap-gutter-md sm:grid-cols-2 xl:grid-cols-3">
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.owedFromCharges }}</dt>
                        <dd
                            class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                            data-testid="owed-charges"
                            [zxValueFlash]="totals().owedFromChargesInCents"
                            [zxValueFlashKey]="accountId() + ':cycle-owed-charges'"
                        >
                            {{ totals().owedFromChargesInCents | zxMoney }}
                        </dd>
                    </div>
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.owedFromProjected }}</dt>
                        <dd
                            class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                            data-testid="owed-projected"
                            [zxValueFlash]="totals().owedFromProjectedInCents"
                            [zxValueFlashKey]="accountId() + ':cycle-owed-projected'"
                        >
                            {{ totals().owedFromProjectedInCents | zxMoney }}
                        </dd>
                    </div>
                    @if (ownShare() !== null) {
                        <div class="zx-content-in flex min-w-0 flex-col gap-gutter-xs">
                            <dt class="font-label text-label-md text-on-surface-variant">{{ texts.ownShareCycle }}</dt>
                            <dd class="m-0 flex w-fit flex-col gap-gutter-xs" data-testid="own-share-cycle">
                                <span
                                    class="w-fit rounded-sm font-mono text-mono-md tabular-nums"
                                    [zxValueFlash]="ownShare() ?? 0"
                                    [zxValueFlashKey]="accountId() + ':cycle-own'"
                                    >{{ ownShare() ?? 0 | zxMoney }}</span
                                >
                                <span class="font-label text-label-md text-on-surface-variant">{{
                                    texts.ownShareCycleNote
                                }}</span>
                            </dd>
                        </div>
                    }
                </dl>
            </section>
        }
    `,
})
export class CycleTotalsComponent {
    readonly totals = input.required<CycleTotals>();
    readonly accountId = input.required<string>();
    readonly status = input<CycleStatus>("CURRENT");

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly owed = computed(() => owedOf(this.totals().owedToMeInCents));
    protected readonly closed = computed(() => this.status() === "CLOSED");
    // En un ciclo cerrado no hay parte propia: aunque llegue un valor, no se muestra ni se deriva.
    protected readonly ownShare = computed(() => {
        const share = this.totals().ownShareInCents;
        return this.closed() || !isKnown(share) ? null : share;
    });
}
