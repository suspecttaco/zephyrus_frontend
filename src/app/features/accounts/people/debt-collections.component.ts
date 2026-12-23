import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import {
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    formatTime,
    MoneyPipe,
    TIME_ZONE,
    ValueFlashDirective,
    type BlockState,
} from "@app/shared";
import { MovementsPagerComponent } from "../movements/movements-pager.component";
import type { DebtCollectionPage } from "./people-model";
import { PeopleDebtsSkeletonComponent } from "./people-debts-skeleton.component";
import { PEOPLE_TEXTS } from "./people-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-debt-collections",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DatePipe,
        EmptyStateComponent,
        ErrorStateComponent,
        MoneyPipe,
        MovementsPagerComponent,
        PeopleDebtsSkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            [attr.aria-label]="texts.historyRegion"
            [attr.aria-busy]="state().status === 'loading'"
        >
            <h2 id="collections-heading" class="font-headline text-title-lg text-on-surface">{{ texts.title }}</h2>
            @if (state().status === "error") {
                <zx-error-state
                    [compact]="true"
                    [error]="state().error"
                    [message]="texts.failed"
                    (retry)="retry.emit()"
                />
            } @else if (state().data; as page) {
                @if (page.data.length === 0) {
                    <zx-empty-state icon="payments" [title]="texts.emptyTitle" [message]="texts.emptyMessage" />
                } @else {
                    <ul class="zx-content-in m-0 flex list-none flex-col p-0" [attr.aria-label]="texts.region">
                        @for (item of rows(); track item.id; let index = $index) {
                            <li
                                class="zx-item-in flex items-center justify-between gap-gutter-md border-t border-outline-variant py-gutter-sm"
                                [style.--zx-index]="stagger(index)"
                                data-testid="collection-row"
                            >
                                <span class="flex min-w-0 flex-col">
                                    <span
                                        class="font-label text-title-md text-on-surface [overflow-wrap:anywhere]"
                                        data-testid="collection-account"
                                        >{{ item.account }}</span
                                    >
                                    @if (item.note; as note) {
                                        <span
                                            class="font-label text-label-sm text-on-surface-variant [overflow-wrap:anywhere]"
                                            data-testid="collection-note"
                                            >{{ note }}</span
                                        >
                                    }
                                    <span
                                        class="font-label text-label-sm tabular-nums text-on-surface-variant"
                                        data-testid="collection-when"
                                        >{{ item.createdAt | zxDate }} · {{ item.time }}</span
                                    >
                                </span>
                                <span
                                    class="shrink-0 rounded-sm font-mono text-title-md font-medium tabular-nums text-on-surface"
                                    data-testid="collection-amount"
                                    [zxValueFlash]="item.amountInCents"
                                    >{{ item.amountInCents | zxMoney }}</span
                                >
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
                <zx-people-debts-skeleton kind="lines" />
            }
        </section>
    `,
})
export class DebtCollectionsComponent {
    private readonly timeZone = inject(TIME_ZONE);

    readonly state = input.required<BlockState<DebtCollectionPage>>();
    readonly accountNames = input<ReadonlyMap<string, string>>(new Map());
    readonly retry = output();
    readonly pageChange = output<number>();

    protected readonly texts = PEOPLE_TEXTS.collections;
    protected readonly rows = computed(() =>
        (this.state().data?.data ?? []).map((item) => {
            const name = this.accountNames().get(item.accountId);
            return {
                id: item.id,
                createdAt: item.createdAt,
                amountInCents: item.amountInCents,
                account: name === undefined ? this.texts.otherAccount : this.texts.intoAccount(name),
                note: item.note === null ? null : this.texts.note(item.note),
                time: formatTime(item.createdAt, { timeZone: this.timeZone }),
            };
        }),
    );

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }
}
