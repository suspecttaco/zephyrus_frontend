import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    output,
    signal,
    type AnimationCallbackEvent,
} from "@angular/core";
import { leavePane, paneClass, SelectFieldComponent, type SelectOption } from "@app/shared";
import { injectIsPhone } from "../../../shared/layout/phone-query";
import { sortByName, type Account } from "../account-model";
import { filterOptions, injectPersonalCategories, keptOptions } from "@app/core/categories";
import { FREQUENCIES, type Frequency } from "./recurring-model";
import { chipClasses } from "./recurring-view";
import { SORT_KEYS, type RecurringParams, type SortKey } from "./recurring-params";
import { RECURRING_TEXTS } from "./recurring-texts";

export type FilterChange = Partial<Pick<RecurringParams, "frequency" | "accountId" | "category" | "sort">>;

const FREQUENCY_OPTIONS: readonly { value: Frequency | ""; label: string }[] = [
    { value: "", label: RECURRING_TEXTS.frequencyAll },
    ...FREQUENCIES.map((value) => ({ value, label: RECURRING_TEXTS.frequencyLabels[value] })),
];

const SORT_OPTIONS: SelectOption[] = SORT_KEYS.map((value) => ({ value, label: RECURRING_TEXTS.sortLabels[value] }));

const MORE =
    "inline-flex min-h-11 items-center gap-gutter-xs rounded px-gutter-sm font-label text-label-lg text-primary transition-colors duration-state-change hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";

@Component({
    selector: "zx-recurring-filters",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [SelectFieldComponent],
    host: { class: "flex flex-col gap-gutter-sm" },
    template: `
        <div
            class="flex flex-wrap items-center gap-gutter-sm max-md:flex-nowrap max-md:gap-2 max-md:overflow-x-auto max-md:pb-1 no-scrollbar"
            role="group"
            [attr.aria-label]="texts.frequencyLabel"
        >
            @for (option of frequencyOptions; track option.value) {
                <button
                    type="button"
                    [class]="chip(option.value === frequency())"
                    [attr.aria-pressed]="option.value === frequency() ? 'true' : 'false'"
                    [attr.data-testid]="'frequency-' + (option.value === '' ? 'all' : option.value)"
                    (click)="filtersChange.emit({ frequency: option.value })"
                >
                    {{ option.label }}
                </button>
            }
            @if (!phone()) {
                <button
                    type="button"
                    [class]="moreClass"
                    aria-controls="recurring-more-filters"
                    [attr.aria-expanded]="open() ? 'true' : 'false'"
                    data-testid="more-filters"
                    (click)="userOpen.set(!open())"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">tune</span>
                    <span>{{ texts.moreFilters }}</span>
                </button>
            }
        </div>
        @if (!phone()) {
            <div id="recurring-more-filters" class="grid empty:hidden">
                @if (open()) {
                    <div [class]="panelClass" (animate.leave)="leave($event)">
                        <div class="min-h-0">
                            <div
                                class="grid gap-gutter-md rounded border border-outline-variant bg-surface-container-low p-gutter-md sm:grid-cols-3"
                            >
                                <zx-select-field
                                    [label]="texts.accountFilter"
                                    [options]="accountOptions()"
                                    [value]="accountId()"
                                    (valueChange)="filtersChange.emit({ accountId: $event })"
                                />
                                <zx-select-field
                                    [label]="texts.categoryFilter"
                                    [options]="categoryOptions()"
                                    [value]="category()"
                                    (valueChange)="filtersChange.emit({ category: $event })"
                                />
                                <zx-select-field
                                    [label]="texts.sortLabel"
                                    [options]="sortOptions"
                                    [value]="sort()"
                                    (valueChange)="filtersChange.emit({ sort: toSort($event) })"
                                />
                            </div>
                        </div>
                    </div>
                }
            </div>
        }
    `,
})
export class RecurringFiltersComponent {
    readonly frequency = input<Frequency | "">("");
    readonly accountId = input("");
    readonly category = input("");
    readonly sort = input<SortKey>("nombre");
    readonly accounts = input<readonly Account[]>([]);
    readonly filtersChange = output<FilterChange>();

    protected readonly phone = injectIsPhone();
    protected readonly texts = RECURRING_TEXTS;
    protected readonly frequencyOptions = FREQUENCY_OPTIONS;
    private readonly categories = injectPersonalCategories("row");
    protected readonly categoryOptions = computed<SelectOption[]>(() => {
        const list = this.categories.list();
        return [
            { value: "", label: RECURRING_TEXTS.allCategories },
            ...keptOptions(filterOptions(list.items), list.status, this.category()),
        ];
    });
    protected readonly sortOptions = SORT_OPTIONS;
    protected readonly moreClass = MORE;
    protected readonly panelClass = paneClass("forward");
    protected readonly userOpen = signal<boolean | null>(null);

    protected readonly accountOptions = computed<SelectOption[]>(() => [
        { value: "", label: RECURRING_TEXTS.allAccounts },
        ...sortByName(this.accounts()).map((account) => ({ value: account.id, label: account.name })),
    ]);
    protected readonly advanced = computed(
        () => this.accountId() !== "" || this.category() !== "" || this.sort() !== "nombre",
    );
    protected readonly open = computed(() => this.userOpen() ?? this.advanced());

    protected chip(selected: boolean): string {
        return chipClasses(selected, this.phone());
    }

    protected toSort(value: string): SortKey {
        return SORT_KEYS.find((item) => item === value) ?? "nombre";
    }

    protected leave(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }
}
