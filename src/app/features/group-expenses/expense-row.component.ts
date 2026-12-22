import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { MemberDirectory } from "@app/core/groups";
import { DatePipe, formatMoney, MoneyPipe } from "@app/shared";
import { categoryIcon, ExpenseCategories } from "@app/core/expense-categories";
import { myShareOf, payerLine, type Expense } from "./expense-model";
import { EXPENSE_TEXTS } from "./expenses-texts";

@Component({
    selector: "zx-expense-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, MoneyPipe, RouterLink],
    host: { class: "block min-w-0" },
    template: `
        <a
            class="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-md transition duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary md:gap-gutter-md md:px-gutter-lg"
            [routerLink]="['/gastos-grupo', expense().id]"
        >
            <div class="flex min-w-0 items-center gap-gutter-sm md:gap-gutter-md">
                <span
                    class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container"
                    aria-hidden="true"
                >
                    <span class="material-symbols-outlined text-[20px]">{{ icon() }}</span>
                </span>
                <div class="flex min-w-0 flex-col gap-0.5">
                    <span
                        class="truncate font-label text-label-lg text-on-surface"
                        data-testid="expense-title"
                        [title]="expense().description"
                        >{{ expense().description }}</span
                    >
                    <span
                        class="hidden truncate font-body text-body-md text-on-surface-variant md:block"
                        data-testid="expense-meta-desktop"
                    >
                        {{ expense().date | zxDate: "short" }} · {{ payer() }}
                        @if (categoryName(); as name) {
                            · {{ name }}
                        }
                    </span>
                    <span
                        class="truncate font-body text-body-md text-on-surface-variant md:hidden"
                        data-testid="expense-meta-mobile"
                    >
                        {{ expense().date | zxDate: "short" }} · {{ mobilePayer() }}
                        @if (mine() && categoryName(); as name) {
                            · {{ name }}
                        }
                    </span>
                </div>
            </div>
            <div class="flex shrink-0 flex-col items-end gap-0.5">
                <span
                    class="whitespace-nowrap font-mono text-title-md font-medium tabular-nums text-on-surface"
                    data-testid="expense-amount"
                    >{{ expense().amountInCents | zxMoney }}</span
                >
                @if (shareLine(); as line) {
                    <span
                        class="whitespace-nowrap font-label text-label-sm tabular-nums"
                        [class]="mine() ? 'text-primary' : 'text-on-surface-variant'"
                        data-testid="share"
                        >{{ line }}</span
                    >
                }
            </div>
        </a>
    `,
})
export class ExpenseRowComponent {
    readonly expense = input.required<Expense>();
    readonly myId = input<string | null>(null);
    readonly isMember = input<boolean | null>(null);

    private readonly directory = inject(MemberDirectory);
    private readonly categories = inject(ExpenseCategories);

    protected readonly texts = EXPENSE_TEXTS;
    protected readonly categoryName = computed(() => this.categories.byId(this.expense().categoryId)?.name ?? null);
    protected readonly icon = computed(() => categoryIcon(this.categoryName() ?? undefined));
    protected readonly mine = computed(() => this.myId() !== null && this.expense().paidBy === this.myId());
    protected readonly payer = computed(() =>
        payerLine(this.expense(), this.myId(), (id) => this.directory.nameOf(id)),
    );
    // En móvil el mockup nombra a quien pagó sin «Pagó» y solo repite la categoría cuando pagaste tú.
    protected readonly mobilePayer = computed(() =>
        this.mine() ? this.texts.paidYou : this.directory.nameOf(this.expense().paidBy),
    );
    protected readonly shareLine = computed(() => {
        const share = myShareOf(this.expense(), this.myId());
        if (share !== null) {
            return this.texts.yourShare(formatMoney(share));
        }
        return this.isMember() === true ? this.texts.notParticipating : null;
    });
}
