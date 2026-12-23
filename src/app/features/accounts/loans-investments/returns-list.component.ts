import { ChangeDetectionStrategy, Component, inject, input, output } from "@angular/core";
import {
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    formatTime,
    SkeletonComponent,
    TIME_ZONE,
    type BlockState,
} from "@app/shared";
import { MovementsPagerComponent } from "../movements/movements-pager.component";
import type { ReturnPage } from "./loans-investments-model";
import { LI_TEXTS } from "./loans-investments-texts";
import { ReturnValueComponent } from "./return-value.component";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-returns-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DatePipe,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        ReturnValueComponent,
        SkeletonComponent,
    ],
    host: { class: "block" },
    template: `
        <div class="flex flex-col gap-gutter-sm" [attr.aria-busy]="state().status === 'loading'">
            @if (state().status === "error") {
                <zx-error-state [compact]="true" [error]="state().error" (retry)="retry.emit()" />
            } @else if (state().data; as page) {
                <span
                    class="font-label text-label-md text-on-surface-variant tabular-nums"
                    data-testid="returns-total"
                    >{{ texts.returnsTotal(page.total) }}</span
                >
                @if (page.data.length === 0) {
                    <zx-empty-state icon="show_chart" [title]="texts.returnsEmpty" [message]="texts.notice" />
                } @else {
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.returnsRegion">
                        @for (item of page.data; track item.id; let index = $index) {
                            <li
                                class="zx-item-in flex items-center justify-between gap-gutter-md border-t border-outline-variant py-gutter-sm"
                                [style.--zx-index]="stagger(index)"
                                data-testid="return-row"
                            >
                                <span class="flex min-w-0 flex-col gap-0.5">
                                    <span
                                        class="font-label text-title-md text-on-surface [overflow-wrap:anywhere]"
                                        data-testid="return-description"
                                        >{{ item.description ?? texts.noDescription }}</span
                                    >
                                    <span class="font-label text-label-sm text-on-surface-variant tabular-nums"
                                        >{{ item.createdAt | zxDate }} · {{ timeOf(item.createdAt) }}</span
                                    >
                                </span>
                                <zx-return-value class="shrink-0" [plain]="true" [amount]="item.amountInCents" />
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <zx-movements-pager
                            [page]="page.page"
                            [totalPages]="page.totalPages"
                            [label]="texts.returnsPagination"
                            (pageChange)="pageChange.emit($event)"
                        />
                    }
                }
            } @else {
                <zx-skeleton kind="list" [rows]="3" />
            }
        </div>
    `,
})
export class ReturnsListComponent {
    private readonly timeZone = inject(TIME_ZONE);

    readonly state = input.required<BlockState<ReturnPage>>();
    readonly retry = output();
    readonly pageChange = output<number>();

    protected readonly texts = LI_TEXTS.investmentDetail;

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected timeOf(value: string): string {
        return formatTime(value, { timeZone: this.timeZone });
    }
}
