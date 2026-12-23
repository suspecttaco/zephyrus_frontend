import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import type { DebtCollection, DebtCollectionPage, HouseholdDebt } from "@app/core/household-debts";
import {
    DatePipe,
    ErrorStateComponent,
    formatMoney,
    formatTime,
    MoneyPipe,
    TIME_ZONE,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import { MovementsPagerComponent } from "../accounts/movements/movements-pager.component";
import { DebtsSkeletonComponent } from "./debts-skeleton.component";
import { DEBT_TEXTS } from "./debts-texts";
import { personOf } from "./people";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-debt-collections",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DatePipe,
        DebtsSkeletonComponent,
        ErrorStateComponent,
        MoneyPipe,
        MovementsPagerComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            [attr.aria-label]="texts.collectionsRegion"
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
                    <div
                        class="flex flex-col items-center gap-gutter-xs rounded-md border border-dashed border-outline-variant bg-surface-container-low p-gutter-xl text-center"
                        data-testid="collections-empty"
                    >
                        <span
                            class="mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-surface-container text-on-surface-variant"
                        >
                            <span class="material-symbols-outlined text-[20px]" aria-hidden="true">payments</span>
                        </span>
                        <span class="font-label text-label-lg text-on-surface">{{ texts.collectionsEmpty }}</span>
                        <span class="font-body text-body-md text-on-surface-variant">{{
                            texts.collectionsEmptyMessage
                        }}</span>
                    </div>
                } @else {
                    <ul class="zx-content-in m-0 flex list-none flex-col p-0" [attr.aria-label]="texts.collectionsList">
                        @for (item of rows(); track item.id; let index = $index) {
                            <li
                                class="zx-item-in flex items-center justify-between gap-gutter-md border-t border-outline-variant py-gutter-sm"
                                [style.--zx-index]="stagger(index)"
                                data-testid="collection-row"
                            >
                                <span class="flex min-w-0 flex-col">
                                    <span
                                        class="font-label text-title-md text-on-surface [overflow-wrap:anywhere]"
                                        data-testid="collection-author"
                                        >{{ item.author }}</span
                                    >
                                    <span
                                        class="font-label text-label-sm tabular-nums text-on-surface-variant"
                                        data-testid="collection-when"
                                        >{{ item.createdAt | zxDate }} · {{ item.time }}</span
                                    >
                                </span>
                                <span class="flex shrink-0 flex-col items-end">
                                    <span
                                        class="font-mono text-title-md font-medium tabular-nums text-on-surface"
                                        data-testid="collection-amount"
                                        [zxValueFlash]="item.amountInCents"
                                        >{{ item.amountInCents | zxMoney }}</span
                                    >
                                    <span
                                        class="font-label text-label-sm text-on-surface-variant"
                                        data-testid="collection-remaining"
                                        >{{ item.remaining }}</span
                                    >
                                </span>
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <div class="flex justify-end" data-testid="collections-pager">
                            <zx-movements-pager
                                [page]="page.page"
                                [totalPages]="page.totalPages"
                                (pageChange)="pageChange.emit($event)"
                            />
                        </div>
                    }
                }
            } @else {
                <zx-debts-skeleton kind="rows" />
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
