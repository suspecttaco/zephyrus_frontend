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
    host: { class: "block" },
    template: `
        <a
            class="flex flex-col gap-gutter-sm rounded px-gutter-sm py-gutter-md transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:flex-row lg:items-center lg:justify-between"
            [routerLink]="['/gastos-grupo', expense().id]"
        >
            <span class="flex min-w-0 items-start gap-gutter-md">
                <span
                    class="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-surface-container text-on-surface"
                    aria-hidden="true"
                >
                    <span class="material-symbols-outlined text-title-md">{{ icon() }}</span>
                </span>
                <span class="flex min-w-0 flex-col gap-gutter-xs">
                    <span class="truncate font-title text-title-md text-on-surface" [title]="expense().description">{{
                        expense().description
                    }}</span>
                    <span class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]">
                        {{ expense().date | zxDate: "short" }} · {{ payer() }}
                        @if (categoryName(); as name) {
                            · {{ name }}
                        }
                    </span>
                </span>
            </span>
            <span class="flex flex-col gap-gutter-xs pl-[3.25rem] lg:shrink-0 lg:items-end lg:pl-0 lg:text-right">
                <span class="font-mono text-mono-md tabular-nums text-on-surface">{{
                    expense().amountInCents | zxMoney
                }}</span>
                @if (shareLine(); as line) {
                    <span class="font-label text-label-md text-on-surface-variant" data-testid="share">{{ line }}</span>
                }
            </span>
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
    protected readonly payer = computed(() =>
        payerLine(this.expense(), this.myId(), (id) => this.directory.nameOf(id)),
    );
    protected readonly shareLine = computed(() => {
        const share = myShareOf(this.expense(), this.myId());
        if (share !== null) {
            return this.texts.yourShare(formatMoney(share));
        }
        return this.isMember() === true ? this.texts.notParticipating : null;
    });
}
