import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { ButtonComponent, IconButtonComponent, SelectFieldComponent, type SelectOption } from "@app/shared";
import type { Category } from "./expense-model";
import { ALL_PERIODS, monthLabel, shiftMonth } from "./expenses-params";
import { EXPENSE_TEXTS } from "./expenses-texts";

@Component({
    selector: "zx-expenses-filters",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent, IconButtonComponent, SelectFieldComponent],
    host: { class: "block" },
    template: `
        <div class="flex flex-wrap items-end gap-gutter-md" role="group" [attr.aria-label]="texts.filtersLabel">
            <div class="flex flex-wrap items-center gap-gutter-sm" role="group" [attr.aria-label]="texts.period">
                @if (!allPeriods()) {
                    <button
                        zxIconButton
                        type="button"
                        data-testid="previous-month"
                        [label]="texts.previousMonth"
                        (click)="monthChange.emit(previous())"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">chevron_left</span>
                    </button>
                }
                <span
                    class="min-w-36 text-center font-title text-title-md text-on-surface"
                    aria-live="polite"
                    data-testid="period-label"
                    >{{ periodLabel() }}</span
                >
                @if (!allPeriods()) {
                    <button
                        zxIconButton
                        type="button"
                        data-testid="next-month"
                        [label]="texts.nextMonth"
                        (click)="monthChange.emit(next())"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">chevron_right</span>
                    </button>
                }
                <button zxButton type="button" variant="secondary" (click)="toggleAll()">
                    {{ allPeriods() ? texts.currentMonth : texts.allPeriods }}
                </button>
            </div>
            <zx-select-field
                class="min-w-48 flex-1 sm:max-w-xs"
                [label]="texts.category"
                [options]="categoryOptions()"
                [value]="categoryId() ?? ''"
                (valueChange)="categoryChange.emit($event === '' ? null : $event)"
            />
        </div>
    `,
})
export class ExpensesFiltersComponent {
    readonly month = input.required<string>();
    readonly currentMonth = input.required<string>();
    readonly categoryId = input<string | null>(null);
    readonly categories = input<readonly Category[]>([]);

    readonly monthChange = output<string>();
    readonly categoryChange = output<string | null>();

    protected readonly texts = EXPENSE_TEXTS;
    protected readonly allPeriods = computed(() => this.month() === ALL_PERIODS);
    protected readonly periodLabel = computed(() =>
        this.allPeriods() ? this.texts.allPeriods : monthLabel(this.month()),
    );
    protected readonly previous = computed(() => shiftMonth(this.month(), -1));
    protected readonly next = computed(() => shiftMonth(this.month(), 1));
    protected readonly categoryOptions = computed<SelectOption[]>(() => [
        { value: "", label: this.texts.allCategories },
        ...this.categories().map((category) => ({ value: category.id, label: category.name })),
    ]);

    protected toggleAll(): void {
        this.monthChange.emit(this.allPeriods() ? this.currentMonth() : ALL_PERIODS);
    }
}
