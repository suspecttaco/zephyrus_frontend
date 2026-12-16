import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import {
    CardDirective,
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
    imports: [CardDirective, ErrorStateComponent, MoneyPipe, SkeletonComponent, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            zxCard
            class="flex flex-col gap-gutter-sm"
            aria-labelledby="people-summary-heading"
            [attr.aria-busy]="state().status === 'loading'"
        >
            <h2 id="people-summary-heading" class="font-label text-label-lg text-on-surface-variant">
                {{ texts.title }}
            </h2>
            @if (state().status === "error") {
                <zx-error-state
                    [compact]="true"
                    [error]="state().error"
                    [message]="texts.failed"
                    (retry)="retry.emit()"
                />
            } @else if (state().data; as data) {
                <div class="zx-content-in flex flex-col gap-gutter-sm">
                    <span
                        class="w-fit max-w-full rounded-sm font-headline text-headline-lg tabular-nums text-on-surface [overflow-wrap:anywhere]"
                        data-testid="summary-total"
                        [zxValueFlash]="data.totalRemainingInCents"
                        >{{ data.totalRemainingInCents | zxMoney }}</span
                    >
                    @if (data.count === 0) {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="summary-empty">
                            {{ texts.nothing }}
                        </p>
                    } @else {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="summary-count">
                            {{ texts.openDebts(data.count) }}
                        </p>
                    }
                    @if (differs()) {
                        <p
                            class="m-0 flex w-fit flex-col gap-gutter-xs font-label text-label-lg text-on-surface"
                            data-testid="summary-due-now"
                        >
                            <span class="w-fit rounded-sm tabular-nums" [zxValueFlash]="data.dueNowInCents">{{
                                texts.dueNow(dueNowText())
                            }}</span>
                            <span class="font-label text-label-md text-on-surface-variant">{{ texts.dueNowHelp }}</span>
                        </p>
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
