import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { MoneyPipe, ValueFlashDirective } from "@app/shared";
import type { MovementTotals } from "./movement-model";
import { MOVEMENT_TEXTS } from "./movements-texts";

interface Metric {
    id: string;
    label: string;
    cents: number;
    count: number | null;
    tone: string;
    sign: "always" | "auto";
}

@Component({
    selector: "zx-movement-totals",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, ValueFlashDirective],
    host: { class: "block" },
    template: `
        @if (totals(); as data) {
            <section
                class="zx-content-in grid grid-cols-2 gap-gutter-sm lg:grid-cols-4"
                [class.gap-y-gutter-xs]="compact()"
                [attr.aria-label]="region()"
            >
                @for (metric of metrics(); track metric.id) {
                    <div
                        class="flex min-w-0 flex-col"
                        [class.gap-gutter-xs]="!compact()"
                        [class]="
                            compact()
                                ? 'rounded bg-surface-container-low px-gutter-sm py-gutter-xs'
                                : 'rounded border border-outline-variant bg-surface-container-low p-gutter-md'
                        "
                        [attr.data-testid]="'total-' + metric.id"
                    >
                        <span class="font-label text-label-md text-on-surface-variant">{{ metric.label }}</span>
                        <span
                            class="w-fit max-w-full rounded-sm font-headline tabular-nums break-words"
                            [class]="metric.tone + (compact() ? ' text-title-md' : ' text-title-lg')"
                            [zxValueFlash]="metric.cents"
                        >
                            {{ metric.cents | zxMoney: undefined : metric.sign }}
                        </span>
                        @if (metric.count !== null) {
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.totalsCount(metric.count)
                            }}</span>
                        }
                    </div>
                }
            </section>
        }
    `,
})
export class MovementTotalsComponent {
    readonly totals = input<MovementTotals | null | undefined>();
    readonly period = input<"filter" | "month">("filter");
    readonly density = input<"default" | "compact">("default");

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly compact = computed(() => this.density() === "compact");
    protected readonly region = computed(() =>
        this.period() === "month" ? MOVEMENT_TEXTS.totalsMonthRegion : MOVEMENT_TEXTS.totalsRegion,
    );
    protected readonly metrics = computed<Metric[]>(() => {
        const data = this.totals();
        if (!data) {
            return [];
        }
        const month = this.period() === "month";
        return [
            {
                id: "income",
                label: month ? MOVEMENT_TEXTS.totalsMonthIncome : MOVEMENT_TEXTS.totalsIncome,
                cents: data.incomeInCents,
                count: data.incomeCount,
                tone: "text-success",
                sign: "auto",
            },
            {
                id: "expense",
                label: month ? MOVEMENT_TEXTS.totalsMonthExpense : MOVEMENT_TEXTS.totalsExpense,
                cents: data.expenseInCents,
                count: data.expenseCount,
                tone: "text-error",
                sign: "auto",
            },
            {
                id: "net",
                label: month ? MOVEMENT_TEXTS.totalsMonthNet : MOVEMENT_TEXTS.totalsNet,
                cents: data.netInCents,
                count: null,
                tone: "text-on-surface",
                sign: "always",
            },
            {
                id: "transfer",
                label: MOVEMENT_TEXTS.totalsTransfer,
                cents: data.transferInCents,
                count: data.transferCount,
                tone: "text-on-surface",
                sign: "auto",
            },
        ];
    });
}
