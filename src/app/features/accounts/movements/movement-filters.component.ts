import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    output,
    type OnInit,
    signal,
    type AnimationCallbackEvent,
} from "@angular/core";
import {
    buttonClasses,
    ChipGroupComponent,
    DateFieldComponent,
    leavePane,
    paneClass,
    SelectFieldComponent,
    type ChipOption,
    type SelectOption,
} from "@app/shared";
import { countHiddenFilters, hasActiveFilters, rangeError, type MovementFilters } from "./movement-filters";
import { CATEGORY_LABELS, MOVEMENT_CATEGORIES } from "./movement-model";
import { MOVEMENT_TEXTS } from "./movements-texts";

const TYPE_OPTIONS: ChipOption[] = [
    { value: "", label: MOVEMENT_TEXTS.filterAll },
    { value: "INCOME", label: MOVEMENT_TEXTS.filterIncome },
    { value: "EXPENSE", label: MOVEMENT_TEXTS.filterExpense },
    { value: "TRANSFER", label: MOVEMENT_TEXTS.filterTransfer },
];

const CATEGORY_OPTIONS: SelectOption[] = [
    { value: "", label: MOVEMENT_TEXTS.allCategories },
    ...MOVEMENT_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] })),
];

let nextPanelId = 0;

@Component({
    selector: "zx-movement-filters",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ChipGroupComponent, DateFieldComponent, SelectFieldComponent],
    host: { class: "flex flex-col gap-gutter-md" },
    template: `
        <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
            <zx-chip-group
                [label]="texts.filtersLabel"
                [options]="typeOptions"
                [value]="filters().type"
                (valueChange)="changed.emit({ type: $any($event) })"
            />
            <div class="flex flex-wrap items-center gap-gutter-sm">
                @if (active()) {
                    <button type="button" [class]="linkClasses" (click)="cleared.emit()">
                        {{ texts.clearFilters }}
                    </button>
                }
                <button
                    type="button"
                    [class]="toggleClasses"
                    [attr.aria-expanded]="open() ? 'true' : 'false'"
                    [attr.aria-controls]="panelId"
                    (click)="toggle()"
                >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">tune</span>
                    {{ hiddenCount() > 0 ? texts.moreFiltersCount(hiddenCount()) : texts.moreFilters }}
                </button>
            </div>
        </div>
        <div class="grid empty:hidden" [id]="panelId">
            @if (open()) {
                <div [class]="panelClass()" (animate.leave)="leaveBackward($event)">
                    <div
                        class="grid min-h-0 gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-md sm:grid-cols-3"
                    >
                        <zx-select-field
                            [label]="texts.category"
                            [options]="categoryOptions"
                            [disabled]="filters().type === 'TRANSFER'"
                            [value]="filters().category"
                            (valueChange)="changed.emit({ category: $any($event) })"
                        />
                        <zx-date-field
                            [label]="texts.from"
                            [value]="filters().from"
                            (valueChange)="changed.emit({ from: $event })"
                        />
                        <zx-date-field
                            [label]="texts.to"
                            [value]="filters().to"
                            [touched]="true"
                            [invalid]="range() !== null"
                            [errors]="rangeErrors()"
                            (valueChange)="changed.emit({ to: $event })"
                        />
                    </div>
                </div>
            }
        </div>
    `,
})
export class MovementFiltersComponent implements OnInit {
    readonly filters = input.required<MovementFilters>();
    readonly changed = output<Partial<MovementFilters>>();
    readonly cleared = output();

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly typeOptions = TYPE_OPTIONS;
    protected readonly categoryOptions = CATEGORY_OPTIONS;
    protected readonly panelId = `movement-filters-${String(nextPanelId++)}`;
    protected readonly toggleClasses = buttonClasses("secondary");
    protected readonly linkClasses =
        "min-h-11 rounded px-gutter-sm font-label text-label-lg text-primary transition-colors duration-state-change " +
        "hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " +
        "active:scale-[0.98] motion-reduce:active:scale-100";

    protected readonly open = signal(false);
    private readonly animate = signal(false);

    protected readonly hiddenCount = computed(() => countHiddenFilters(this.filters()));
    protected readonly active = computed(() => hasActiveFilters(this.filters()));
    protected readonly range = computed(() => rangeError(this.filters()));
    protected readonly rangeErrors = computed(() => {
        const message = this.range();
        return message ? [{ kind: "range", message }] : [];
    });
    protected readonly panelClass = computed(() => paneClass(this.animate() ? "forward" : null));

    ngOnInit(): void {
        this.open.set(this.hiddenCount() > 0);
    }

    protected toggle(): void {
        this.animate.set(true);
        this.open.update((value) => !value);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }
}
