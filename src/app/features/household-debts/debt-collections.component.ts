import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import type { DebtCollection, DebtCollectionPage, HouseholdDebt } from "@app/core/household-debts";
import {
    CardDirective,
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    formatTime,
    MoneyPipe,
    PaginationComponent,
    SkeletonComponent,
    TIME_ZONE,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import { DEBT_TEXTS } from "./debts-texts";
import { personOf } from "./people";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-debt-collections",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CardDirective,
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
        <section
            zxCard
            class="flex flex-col gap-gutter-md"
            aria-labelledby="collections-heading"
            [attr.aria-busy]="state().status === 'loading'"
        >
            <h2 id="collections-heading" class="font-headline text-title-lg text-on-surface">
                {{ texts.collectionsTitle }}
            </h2>
            @if (state().status === "error") {
                <zx-error-state
                    [compact]="true"
                    [error]="state().error"
                    [message]="texts.collectionsFailed"
                    (retry)="retry.emit()"
                />
            } @else if (state().data; as page) {
                @if (page.data.length === 0) {
                    <zx-empty-state
                        icon="payments"
                        [title]="texts.collectionsEmpty"
                        [message]="texts.collectionsEmptyMessage"
                    />
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.collectionsRegion"
                    >
                        @for (item of rows(); track item.id; let index = $index) {
                            <li
                                class="zx-item-in flex flex-col gap-gutter-xs py-gutter-md sm:flex-row sm:items-center sm:justify-between"
                                [style.--zx-index]="stagger(index)"
                                data-testid="collection-row"
                            >
                                <span class="flex min-w-0 flex-col gap-gutter-xs">
                                    <span
                                        class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]"
                                        data-testid="collection-author"
                                        >{{ item.author }}</span
                                    >
                                    <span
                                        class="font-label text-label-md text-on-surface-variant"
                                        data-testid="collection-when"
                                        >{{ item.createdAt | zxDate }} · {{ item.time }}</span
                                    >
                                </span>
                                <span class="flex flex-col gap-gutter-xs sm:items-end">
                                    <span
                                        class="font-mono text-mono-md tabular-nums text-on-surface"
                                        data-testid="collection-amount"
                                        [zxValueFlash]="item.amountInCents"
                                        >{{ item.amountInCents | zxMoney }}</span
                                    >
                                    <span
                                        class="font-label text-label-md text-on-surface-variant"
                                        data-testid="collection-remaining"
                                        >{{ item.remaining }}</span
                                    >
                                </span>
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <zx-pagination
                            [page]="page.page"
                            [totalPages]="page.totalPages"
                            [label]="texts.collectionsPagination"
                            (pageChange)="pageChange.emit($event)"
                        />
                    }
                }
            } @else {
                <zx-skeleton kind="list" [rows]="2" />
            }
        </section>
    `,
})
export class DebtCollectionsComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);
    private readonly timeZone = inject(TIME_ZONE);

    readonly state = input.required<BlockState<DebtCollectionPage>>();
    readonly debt = input.required<HouseholdDebt>();
    readonly retry = output();
    readonly pageChange = output<number>();

    protected readonly texts = DEBT_TEXTS;
    protected readonly rows = computed(() =>
        (this.state().data?.data ?? []).map((item: DebtCollection) => {
            const who = personOf(item.collectedBy, this.auth.user()?.id ?? null, this.directory);
            return {
                id: item.id,
                createdAt: item.createdAt,
                amountInCents: item.amountInCents,
                author: this.texts.collectedBy(who, item.collectedBy !== this.debt().creditorUserId),
                time: formatTime(item.createdAt, { timeZone: this.timeZone }),
                remaining: this.texts.remainingAfter(formatMoney(item.remainingAfterInCents)),
            };
        }),
    );

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }
}
