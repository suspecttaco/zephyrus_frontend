import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import {
    ErrorStateComponent,
    formatMoney,
    MoneyPipe,
    SkeletonComponent,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import type { DebtSummary } from "./people-model";
import { PEOPLE_TEXTS } from "./people-texts";

@Component({
    selector: "zx-people-summary",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ErrorStateComponent, MoneyPipe, SkeletonComponent, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-1 rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            [attr.aria-label]="texts.region"
            [attr.aria-busy]="state().status === 'loading'"
        >
            @if (state().status === "error") {
                <zx-error-state
                    [compact]="true"
                    [error]="state().error"
                    [message]="texts.failed"
                    (retry)="retry.emit()"
                />
            } @else if (state().data; as data) {
                <div class="zx-content-in flex min-w-0 flex-col gap-1">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.title }}</span>
                    <span
                        class="w-fit max-w-full font-mono text-headline-md font-medium tabular-nums text-on-surface [overflow-wrap:anywhere]"
                        data-testid="summary-total"
                        [zxValueFlash]="data.totalRemainingInCents"
                        >{{ data.totalRemainingInCents | zxMoney }}</span
                    >
                    <span
                        class="font-label text-label-md tabular-nums text-on-surface-variant"
                        data-testid="summary-count"
                        >{{ texts.openDebts(data.count) }}</span
                    >
                    @if (differs()) {
                        <span
                            class="w-fit rounded-sm font-label text-label-md tabular-nums text-on-surface"
                            data-testid="summary-due-now"
                            [zxValueFlash]="data.dueNowInCents"
                            >{{ texts.dueNow(dueNowText()) }}</span
                        >
                        <span class="font-label text-label-sm text-on-surface-variant" data-testid="summary-due-help">{{
                            texts.dueNowHelp
                        }}</span>
                    }
                </div>
            } @else {
                <zx-skeleton kind="card" [rows]="1" />
            }
        </section>
    `,
})
export class PeopleSummaryComponent {
    readonly state = input.required<BlockState<DebtSummary>>();
    readonly retry = output();

    protected readonly texts = PEOPLE_TEXTS.summary;
    protected readonly differs = computed(() => {
        const data = this.state().data;
        return data !== null && data.count > 0 && data.dueNowInCents !== data.totalRemainingInCents;
    });
    protected readonly dueNowText = computed(() => formatMoney(this.state().data?.dueNowInCents ?? 0));
}
