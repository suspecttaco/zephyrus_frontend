import { ChangeDetectionStrategy, Component, computed, effect, inject, output, signal, untracked } from "@angular/core";
import {
    BadgeComponent,
    Block,
    ButtonComponent,
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    MoneyPipe,
    PaginationComponent,
    SkeletonComponent,
} from "@app/shared";
import type { GlobalMovement, Movement } from "../movements/movement-model";
import type { GlobalMovementPage } from "../movements/movement-model";
import { MovementsApi } from "../movements/movements-api.service";
import { PEOPLE_TEXTS } from "./people-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-movement-source-picker",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BadgeComponent,
        ButtonComponent,
        DatePipe,
        EmptyStateComponent,
        ErrorStateComponent,
        MoneyPipe,
        PaginationComponent,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-sm" },
    template: `
        <h3 class="font-label text-label-lg text-on-surface">{{ texts.movementPickerTitle }}</h3>
        <div [attr.aria-busy]="state().status === 'loading'">
            @if (state().status === "error") {
                <zx-error-state
                    [compact]="true"
                    [error]="state().error"
                    [message]="texts.movementPickerFailed"
                    (retry)="load()"
                />
            } @else if (state().data; as list) {
                @if (list.data.length === 0) {
                    <zx-empty-state
                        icon="swap_vert"
                        [title]="texts.movementPickerEmptyTitle"
                        [message]="texts.movementPickerEmptyMessage"
                    />
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.movementPickerRegion"
                    >
                        @for (item of list.data; track item.id; let index = $index) {
                            <li
                                class="zx-item-in flex flex-col gap-gutter-sm py-gutter-md sm:flex-row sm:items-center sm:justify-between"
                                [style.--zx-index]="stagger(index)"
                                data-testid="movement-option"
                            >
                                <span class="flex min-w-0 flex-col gap-gutter-xs">
                                    <span class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]">{{
                                        item.description
                                    }}</span>
                                    <span
                                        class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                                    >
                                        {{ item.date | zxDate }} · {{ item.accountName }}
                                    </span>
                                    @if (item.receivable.length > 0) {
                                        <zx-badge tone="info" icon="person">{{
                                            texts.alreadyLinked(item.receivable.length)
                                        }}</zx-badge>
                                    }
                                </span>
                                <span class="flex flex-wrap items-center gap-gutter-sm sm:justify-end">
                                    <span class="font-mono text-mono-md tabular-nums">{{
                                        item.amountInCents | zxMoney
                                    }}</span>
                                    @if (item.cashLoan !== null) {
                                        <span
                                            class="font-label text-label-md text-on-surface-variant"
                                            data-testid="cash-loan-row"
                                            >{{ texts.cashLoanRow }}</span
                                        >
                                    } @else {
                                        <button
                                            zxButton
                                            type="button"
                                            variant="secondary"
                                            data-testid="choose-movement"
                                            [attr.aria-label]="texts.choose + ': ' + item.description"
                                            (click)="chosen.emit(item)"
                                        >
                                            {{ texts.choose }}
                                        </button>
                                    }
                                </span>
                            </li>
                        }
                    </ul>
                    @if (list.totalPages > 1) {
                        <zx-pagination
                            [page]="list.page"
                            [totalPages]="list.totalPages"
                            [label]="texts.movementPickerPagination"
                            (pageChange)="goToPage($event)"
                        />
                    }
                }
            } @else {
                <zx-skeleton kind="list" [rows]="3" />
            }
        </div>
    `,
})
export class MovementSourcePickerComponent {
    private readonly api = inject(MovementsApi);
    private readonly block = new Block<GlobalMovementPage>();
    private readonly page = signal(1);

    readonly chosen = output<Movement | GlobalMovement>();

    protected readonly texts = PEOPLE_TEXTS.form;
    protected readonly state = computed(() => this.block.state());

    constructor() {
        effect(() => {
            this.page();
            untracked(() => {
                this.load();
            });
        });
    }

    protected load(): void {
        this.block.load(
            this.api.listAll({ type: "EXPENSE", sortBy: "date", order: "desc", limit: 20, page: this.page() }),
        );
    }

    protected goToPage(page: number): void {
        this.page.set(page);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }
}
