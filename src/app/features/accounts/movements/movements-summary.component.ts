import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { MoneyPipe, ValueFlashDirective } from "@app/shared";
import type { MovementTotals } from "./movement-model";
import { summaryMetrics } from "./movements-summary";
import { MOVEMENT_TEXTS } from "./movements-texts";

@Component({
    selector: "zx-movements-summary",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, ValueFlashDirective],
    host: { class: "block" },
    template: `
        @if (totals(); as data) {
            <section
                class="grid grid-cols-2 items-stretch gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md md:grid-cols-2 md:gap-gutter-md md:p-gutter-lg lg:grid-cols-4"
                [attr.aria-label]="texts.summaryLabel"
            >
                @for (metric of metrics(); track metric.id) {
                    <div
                        class="flex min-w-0 flex-col gap-gutter-xs rounded-md p-gutter-md md:justify-between"
                        [class]="
                            metric.highlighted
                                ? 'bg-primary-container'
                                : 'border border-outline-variant bg-surface-container-low'
                        "
                        [attr.data-testid]="'total-' + metric.id"
                    >
                        <span
                            class="font-label text-label-md"
                            [class]="metric.highlighted ? 'text-on-primary-container' : 'text-on-surface-variant'"
                            >{{ metric.label }}
                            @if (metric.count !== null) {
                                <span class="md:hidden"> ({{ metric.count }})</span>
                            }
                        </span>
                        <span
                            class="w-fit max-w-full rounded-sm font-mono text-title-lg tabular-nums whitespace-nowrap md:text-headline-md md:whitespace-normal"
                            [class]="metric.tone"
                            [zxValueFlash]="metric.cents"
                            >{{ metric.cents | zxMoney: undefined : metric.sign }}</span
                        >
                        @if (metric.count !== null) {
                            <span
                                class="font-label text-label-sm tabular-nums max-md:hidden"
                                [class]="metric.highlighted ? 'text-on-primary-container' : 'text-on-surface-variant'"
                                >{{ texts.totalsCount(metric.count) }}</span
                            >
                        } @else if (metric.note; as note) {
                            <span class="font-label text-label-sm text-on-surface-variant max-md:hidden">{{
                                note
                            }}</span>
                        }
                    </div>
                }
            </section>
        }
    `,
})
export class MovementsSummaryComponent {
    readonly totals = input<MovementTotals | null | undefined>();

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly metrics = computed(() => {
        const data = this.totals();
        return data ? summaryMetrics(data) : [];
    });
}
