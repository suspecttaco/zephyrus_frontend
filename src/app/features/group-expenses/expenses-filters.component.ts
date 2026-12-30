import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import type { CategoryOption } from "@app/core/categories";
import { ALL_PERIODS, monthLabel, shiftMonth } from "./expenses-params";
import { EXPENSE_TEXTS } from "./expenses-texts";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const STEP = `inline-flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant transition duration-state-change hover:bg-surface-container hover:text-on-surface md:h-9 md:w-9 ${FOCUS}`;

import { SelectShellComponent } from "@app/shared";

@Component({
    selector: "zx-expenses-filters",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [SelectShellComponent],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-gutter-md md:px-gutter-lg md:py-gutter-md"
            [attr.aria-label]="texts.filtersLabel"
        >
            <div class="flex items-center justify-between gap-gutter-sm md:flex-wrap md:justify-start">
                <div
                    class="inline-flex items-center gap-gutter-xs rounded-full border border-outline-variant bg-surface-container-low px-gutter-xs py-0.5 md:py-1"
                >
                    @if (!allPeriods()) {
                        <button
                            type="button"
                            [class]="step"
                            data-testid="previous-month"
                            [attr.aria-label]="texts.previousMonth"
                            (click)="monthChange.emit(previous())"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_left</span>
                        </button>
                    }
                    <span
                        class="whitespace-nowrap px-gutter-xs font-label text-label-md text-on-surface md:px-gutter-sm md:text-label-lg"
                        aria-live="polite"
                        data-testid="period-label"
                        >{{ periodLabel() }}</span
                    >
                    @if (!allPeriods()) {
                        <button
                            type="button"
                            [class]="step"
                            data-testid="next-month"
                            [attr.aria-label]="texts.nextMonth"
                            (click)="monthChange.emit(next())"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_right</span>
                        </button>
                    }
                </div>
                <button
                    type="button"
                    class="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full bg-surface-container px-gutter-md font-label text-label-lg text-on-surface transition duration-state-change hover:bg-surface-container-high"
                    [class]="focus"
                    data-testid="toggle-periods"
                    [attr.aria-pressed]="allPeriods()"
                    (click)="toggleAll()"
                >
                    {{ allPeriods() ? texts.currentMonth : texts.allPeriods }}
                </button>
            </div>
            <div class="flex items-center gap-gutter-sm">
                <label
                    class="whitespace-nowrap font-label text-label-lg text-on-surface-variant"
                    for="expenses-category"
                    >{{ texts.category }}</label
                >
                <zx-select-shell class="flex-1 md:flex-none"
                    ><select
                        id="expenses-category"
                        class="min-h-11 w-full min-w-0 appearance-none rounded-full pr-10 border border-outline-variant bg-surface-container-low px-gutter-md font-body text-body-md text-on-surface focus:border-primary"
                        [class]="focus"
                        data-testid="category-select"
                        (change)="onCategory($event)"
                    >
                        <option value="" [selected]="categoryId() === null">{{ texts.allCategories }}</option>
                        @for (category of categories(); track category.value) {
                            <option [value]="category.value" [selected]="category.value === categoryId()">
                                {{ category.label }}
                            </option>
                        }
                    </select></zx-select-shell
                >
            </div>
        </section>
    `,
})
export class ExpensesFiltersComponent {
    readonly month = input.required<string>();
    readonly currentMonth = input.required<string>();
    readonly categoryId = input<string | null>(null);
    readonly categories = input<readonly CategoryOption[]>([]);

    readonly monthChange = output<string>();
    readonly categoryChange = output<string | null>();

    protected readonly texts = EXPENSE_TEXTS;
    protected readonly step = STEP;
    protected readonly focus = FOCUS;
    protected readonly allPeriods = computed(() => this.month() === ALL_PERIODS);
    protected readonly periodLabel = computed(() =>
        this.allPeriods() ? this.texts.allPeriods : monthLabel(this.month()),
    );
    protected readonly previous = computed(() => shiftMonth(this.month(), -1));
    protected readonly next = computed(() => shiftMonth(this.month(), 1));

    protected toggleAll(): void {
        this.monthChange.emit(this.allPeriods() ? this.currentMonth() : ALL_PERIODS);
    }

    protected onCategory(event: Event): void {
        const value = (event.target as HTMLSelectElement).value;
        this.categoryChange.emit(value === "" ? null : value);
    }
}
