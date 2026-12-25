import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { canUseExpense, HouseholdDebtsApi, type DebtExpense, type DebtExpensePage } from "@app/core/household-debts";
import {
    Block,
    buttonClasses,
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    MoneyPipe,
    PaginationComponent,
    SkeletonComponent,
} from "@app/shared";
import type { DebtsContext } from "./debts-context";
import { DEBT_TEXTS } from "./debts-texts";
import { personOf } from "./people";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-debt-expense-picker",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, EmptyStateComponent, ErrorStateComponent, MoneyPipe, PaginationComponent, SkeletonComponent],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-md"
            aria-labelledby="picker-heading"
            [attr.aria-busy]="block.state().status === 'loading'"
        >
            <h2 id="picker-heading" class="font-title text-title-md text-on-surface">{{ texts.pickerTitle }}</h2>
            @if (block.state().status === "error") {
                <zx-error-state [compact]="true" [error]="block.state().error" (retry)="load()" />
            } @else if (block.state().data; as page) {
                @if (page.data.length === 0) {
                    <zx-empty-state
                        icon="receipt_long"
                        [title]="texts.pickerEmpty"
                        [message]="texts.pickerEmptyMessage"
                    />
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.pickerRegion"
                    >
                        @for (item of page.data; track item.id; let index = $index) {
                            <li
                                class="zx-item-in flex flex-col gap-gutter-sm py-gutter-md sm:flex-row sm:items-center sm:justify-between"
                                [style.--zx-index]="stagger(index)"
                                data-testid="picker-row"
                            >
                                <span class="flex min-w-0 flex-col gap-gutter-xs">
                                    <span
                                        class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                        data-testid="picker-description"
                                        >{{ item.description }}</span
                                    >
                                    <span class="font-label text-label-md text-on-surface-variant">
                                        {{ item.date | zxDate }} · {{ payerName(item) }}
                                    </span>
                                </span>
                                <span class="flex flex-wrap items-center gap-gutter-md sm:shrink-0">
                                    <span class="font-mono text-mono-md tabular-nums text-on-surface">{{
                                        item.amountInCents | zxMoney
                                    }}</span>
                                    @if (usable(item)) {
                                        <button
                                            type="button"
                                            [class]="secondaryClasses"
                                            data-testid="picker-choose"
                                            [attr.aria-label]="texts.choose + ': ' + item.description"
                                            (click)="chosen.emit(item)"
                                        >
                                            {{ texts.choose }}
                                        </button>
                                    } @else {
                                        <span
                                            class="font-label text-label-md text-on-surface-variant"
                                            data-testid="picker-unusable"
                                            >{{
                                                erased().has(item.paidBy)
                                                    ? texts.payerDeleted
                                                    : texts.registersBy(payerName(item))
                                            }}</span
                                        >
                                    }
                                </span>
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <zx-pagination
                            [page]="page.page"
                            [totalPages]="page.totalPages"
                            [label]="texts.pickerPagination"
                            (pageChange)="goTo($event)"
                        />
                    }
                }
            } @else {
                <zx-skeleton kind="list" [rows]="3" />
            }
        </section>
    `,
})
export class ExpensePickerComponent {
    private readonly api = inject(HouseholdDebtsApi);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly page = signal(1);

    readonly groupId = input.required<string>();
    readonly ctx = input.required<DebtsContext>();
    // Quienes eliminaron su cuenta: un gasto suyo no admite deudas nuevas.
    readonly erased = input<ReadonlySet<string>>(new Set());
    readonly chosen = output<DebtExpense>();

    protected readonly texts = DEBT_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly block = new Block<DebtExpensePage>();

    constructor() {
        effect(() => {
            const id = this.groupId();
            const page = this.page();
            untracked(() => {
                this.block.load(this.api.expenses(id, page));
            });
        });
    }

    protected load(): void {
        this.block.load(this.api.expenses(this.groupId(), this.page()));
    }

    protected goTo(page: number): void {
        this.page.set(page);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected usable(expense: DebtExpense): boolean {
        const { me, manager, canWrite } = this.ctx();
        return !this.erased().has(expense.paidBy) && canUseExpense(expense, me, manager, canWrite);
    }

    protected payerName(expense: DebtExpense): string {
        return personOf(expense.paidBy, this.auth.user()?.id ?? null, this.directory).name;
    }
}
