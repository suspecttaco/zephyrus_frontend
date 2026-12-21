import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { MoneyPipe, ValueFlashDirective } from "@app/shared";
import type { AccountTotals } from "./account-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";

const FIGURE = "font-mono tabular-nums whitespace-nowrap md:whitespace-normal md:[overflow-wrap:anywhere]";

@Component({
    selector: "zx-account-summary-strip",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, ValueFlashDirective],
    host: {
        "[class]": "classes()",
        role: "group",
        "[attr.aria-label]": "texts.figuresRegion",
    },
    template: `
        <div
            class="flex items-center justify-between gap-gutter-sm rounded-md bg-primary-container p-gutter-md text-on-primary-container md:flex-col md:items-start md:justify-start md:gap-gutter-xs"
            data-testid="strip-liquidity"
        >
            <span class="font-label text-label-md">{{ texts.liquidity }}</span>
            <span
                class="rounded-sm text-title-lg md:text-headline-md"
                [class]="figure"
                [zxValueFlash]="totals().liquidityInCents"
                zxValueFlashKey="accounts-strip:liquidity"
                >{{ totals().liquidityInCents | zxMoney }}</span
            >
        </div>
        @if (totals().hasCredit) {
            <div class="grid grid-cols-2 gap-gutter-sm md:contents">
                <div
                    class="flex flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                    data-testid="strip-debt"
                >
                    <span class="font-label text-label-md text-on-surface-variant">
                        <span class="md:hidden">{{ texts.chargedDebtTotalShort }}</span>
                        <span class="hidden md:inline">{{ texts.chargedDebtTotal }}</span>
                    </span>
                    <span
                        class="rounded-sm text-title-lg md:text-headline-md"
                        [class]="debtClass()"
                        [zxValueFlash]="totals().chargedDebtInCents"
                        zxValueFlashKey="accounts-strip:debt"
                        >{{ totals().chargedDebtInCents | zxMoney }}</span
                    >
                </div>
                <div
                    class="flex flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                    data-testid="strip-available"
                >
                    <span class="font-label text-label-md text-on-surface-variant">
                        <span class="md:hidden">{{ texts.availableCreditTotalShort }}</span>
                        <span class="hidden md:inline">{{ texts.availableCreditTotal }}</span>
                    </span>
                    <span
                        class="rounded-sm text-title-lg text-on-surface md:text-headline-md"
                        [class]="figure"
                        [zxValueFlash]="totals().availableCreditInCents"
                        zxValueFlashKey="accounts-strip:available"
                        >{{ totals().availableCreditInCents | zxMoney }}</span
                    >
                </div>
            </div>
        }
    `,
})
export class AccountSummaryStripComponent {
    readonly totals = input.required<AccountTotals>();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly figure = FIGURE;
    protected readonly classes = computed(
        () =>
            `flex flex-col gap-gutter-sm md:grid md:grid-cols-1 md:gap-gutter-md md:border-t md:border-outline-variant md:pt-gutter-md${this.totals().hasCredit ? " md:grid-cols-3" : ""}`,
    );
    protected readonly debtClass = computed(
        () => `${FIGURE} ${this.totals().chargedDebtInCents > 0 ? "text-error" : "text-on-surface"}`,
    );
}
