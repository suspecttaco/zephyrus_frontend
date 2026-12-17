import { ChangeDetectionStrategy, Component, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import {
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    formatTime,
    MoneyPipe,
    PaginationComponent,
    SkeletonComponent,
    TIME_ZONE,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import type { ContributionPage } from "./loans-investments-model";
import { LI_TEXTS } from "./loans-investments-texts";
import { personOf } from "./person";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-contributions-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DatePipe,
        EmptyStateComponent,
        ErrorStateComponent,
        MoneyPipe,
        PaginationComponent,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <div class="flex flex-col gap-gutter-md" [attr.aria-busy]="state().status === 'loading'">
            @if (state().status === "error") {
                <zx-error-state [compact]="true" [error]="state().error" (retry)="retry.emit()" />
            } @else if (state().data; as page) {
                <span class="font-label text-label-lg text-on-surface-variant" data-testid="contributions-total">{{
                    texts.contributionsTotal(page.total)
                }}</span>
                @if (page.data.length === 0) {
                    <zx-empty-state icon="savings" [title]="texts.contributionsEmpty" [message]="texts.notice" />
                } @else {
                    <ul
                        class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.contributionsRegion"
                    >
                        @for (item of page.data; track item.id; let index = $index) {
                            <li
                                class="zx-item-in flex flex-col gap-gutter-xs py-gutter-md sm:flex-row sm:items-center sm:justify-between"
                                [style.--zx-index]="stagger(index)"
                                data-testid="contribution-row"
                            >
                                <span class="flex min-w-0 flex-col gap-gutter-xs">
                                    <span class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]">{{
                                        texts.contributedBy(nameOf(item.userId))
                                    }}</span>
                                    <span class="font-label text-label-md text-on-surface-variant"
                                        >{{ item.createdAt | zxDate }} · {{ timeOf(item.createdAt) }}</span
                                    >
                                </span>
                                <span
                                    class="font-mono text-mono-md tabular-nums text-on-surface sm:text-right"
                                    data-testid="contribution-amount"
                                    [zxValueFlash]="item.amountInCents"
                                    >{{ item.amountInCents | zxMoney }}</span
                                >
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <zx-pagination
                            [page]="page.page"
                            [totalPages]="page.totalPages"
                            [label]="texts.contributionsPagination"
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
export class ContributionsListComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);
    private readonly timeZone = inject(TIME_ZONE);

    readonly state = input.required<BlockState<ContributionPage>>();
    readonly retry = output();
    readonly pageChange = output<number>();

    protected readonly texts = LI_TEXTS.investmentDetail;

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected nameOf(userId: string): string {
        return personOf(userId, this.auth.user()?.id ?? null, this.directory).name;
    }

    protected timeOf(value: string): string {
        return formatTime(value, { timeZone: this.timeZone });
    }
}
