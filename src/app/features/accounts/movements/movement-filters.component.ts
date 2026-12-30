import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    inject,
    input,
    output,
    type OnInit,
    signal,
    untracked,
    type AnimationCallbackEvent,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import { filterOptions, injectPersonalCategories, keptOptions } from "@app/core/categories";
import { debounceTime, Subject, tap } from "rxjs";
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
import { AccountMultiFilterComponent, type AccountOption } from "./account-multi-filter.component";
import { cleanSearch, SEARCH_MAX } from "./all-movements-filters";
import { countHiddenFilters, hasActiveFilters, rangeError, type MovementFilters } from "./movement-filters";
import { MOVEMENT_TEXTS } from "./movements-texts";
import { injectIsPhone } from "../../../shared/layout/phone-query";

const TYPE_OPTIONS: ChipOption[] = [
    { value: "", label: MOVEMENT_TEXTS.filterAll },
    { value: "INCOME", label: MOVEMENT_TEXTS.filterIncome },
    { value: "EXPENSE", label: MOVEMENT_TEXTS.filterExpense },
    { value: "TRANSFER", label: MOVEMENT_TEXTS.filterTransfer },
];

export const SEARCH_DELAY_MS = 300;

let nextPanelId = 0;

@Component({
    selector: "zx-movement-filters",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AccountMultiFilterComponent, ChipGroupComponent, DateFieldComponent, RouterLink, SelectFieldComponent],
    host: { class: "flex flex-col gap-gutter-md", "[class.max-md:gap-gutter-sm]": 'design() === "global"' },
    template: `
        @if (accounts() !== null && design() === "global") {
            <div class="flex flex-col gap-gutter-xs">
                <div class="relative">
                    <span
                        class="material-symbols-outlined pointer-events-none absolute left-gutter-md top-1/2 -translate-y-1/2 text-[18px] text-outline"
                        aria-hidden="true"
                        >search</span
                    >
                    <input
                        [id]="searchId"
                        type="search"
                        autocomplete="off"
                        [class]="globalSearchClasses"
                        [attr.maxlength]="searchMax"
                        [attr.aria-label]="texts.searchAria"
                        [attr.placeholder]="phone() ? texts.searchPlaceholderPhone : texts.searchPlaceholderDesktop"
                        [value]="searchText()"
                        [attr.aria-invalid]="searchError() ? 'true' : null"
                        (input)="onSearch($event)"
                    />
                </div>
                @if (searchError(); as message) {
                    <p class="zx-error-msg font-label text-label-md text-error">{{ message }}</p>
                }
            </div>
        } @else if (accounts() !== null) {
            <div class="flex flex-col gap-gutter-xs">
                <label [for]="searchId" class="font-label text-label-lg text-on-surface">{{ texts.searchLabel }}</label>
                <div class="relative">
                    <span
                        class="material-symbols-outlined pointer-events-none absolute inset-y-0 left-gutter-md flex items-center text-title-md text-on-surface-variant"
                        aria-hidden="true"
                        >search</span
                    >
                    <input
                        [id]="searchId"
                        type="search"
                        autocomplete="off"
                        [class]="searchClasses"
                        [attr.maxlength]="searchMax"
                        [attr.placeholder]="texts.searchPlaceholder"
                        [value]="searchText()"
                        [attr.aria-invalid]="searchError() ? 'true' : null"
                        (input)="onSearch($event)"
                    />
                </div>
                @if (searchError(); as message) {
                    <p class="zx-error-msg font-label text-label-md text-error">{{ message }}</p>
                }
            </div>
        }
        @if (design() !== "default") {
            <div class="flex items-center md:flex-wrap md:justify-between md:gap-gutter-sm">
                <div
                    role="group"
                    class="flex min-w-0 flex-1 items-center gap-gutter-xs overflow-x-auto pb-gutter-xs md:flex-none md:flex-wrap md:overflow-visible md:pb-0"
                    [attr.aria-label]="texts.filtersGroup"
                >
                    @for (option of typeOptions; track option.value) {
                        <button
                            type="button"
                            class="min-h-11 whitespace-nowrap rounded-full px-gutter-md font-label text-label-md transition-colors duration-state-change md:min-h-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            [class]="option.value === filters().type ? accountActive : accountIdle"
                            [attr.aria-pressed]="option.value === filters().type ? 'true' : 'false'"
                            (click)="changed.emit({ type: $any(option.value) })"
                        >
                            {{ option.label }}
                        </button>
                    }
                </div>
                @if (moreLink(); as link) {
                    <a
                        class="hidden min-h-10 items-center gap-gutter-xs rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-md text-on-surface transition-colors duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:inline-flex"
                        [routerLink]="link.commands"
                        [queryParams]="link.query"
                        data-testid="more-filters-link"
                    >
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">tune</span>
                        {{ texts.moreFilters }}
                    </a>
                } @else {
                    <button
                        type="button"
                        class="hidden min-h-10 items-center gap-gutter-xs rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-md text-on-surface transition-colors duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:inline-flex"
                        [attr.aria-expanded]="open() ? 'true' : 'false'"
                        [attr.aria-controls]="panelId"
                        (click)="toggle()"
                    >
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">tune</span>
                        {{ texts.moreFilters }}
                    </button>
                }
            </div>
        } @else {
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
        }
        <div class="grid empty:hidden" [class.max-md:hidden]="design() !== 'default'" [id]="panelId">
            @if (open()) {
                <div [class]="panelClass()" (animate.leave)="leaveBackward($event)">
                    <div
                        class="grid min-h-0 gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-md sm:grid-cols-3"
                    >
                        <zx-select-field
                            [label]="texts.category"
                            [options]="categoryOptions()"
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
                        @if (accounts(); as list) {
                            <zx-account-multi-filter
                                class="sm:col-span-3"
                                [accounts]="list"
                                [selected]="selectedIds()"
                                (selectedChange)="accountsChanged.emit($event)"
                            />
                        }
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
    readonly design = input<"default" | "account" | "global">("default");
    // En el ciclo de una tarjeta los filtros finos viven en Movimientos: «Más filtros» enlaza allí en vez de abrir el panel.
    readonly moreLink = input<{ commands: readonly string[]; query: Record<string, string> } | null>(null);
    readonly accounts = input<readonly AccountOption[] | null>(null);
    readonly selectedIds = input<readonly string[]>([]);
    readonly query = input("");
    readonly searchError = input<string | null>(null);
    readonly accountsChanged = output<readonly string[]>();
    readonly searchChanged = output<string>();

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly typeOptions = TYPE_OPTIONS;
    private readonly categories = injectPersonalCategories("row");
    protected readonly categoryOptions = computed<SelectOption[]>(() => {
        const list = this.categories.list();
        return [
            { value: "", label: MOVEMENT_TEXTS.allCategories },
            ...keptOptions(filterOptions(list.items), list.status, this.filters().category),
        ];
    });
    protected readonly panelId = `movement-filters-${String(nextPanelId++)}`;
    protected readonly toggleClasses = buttonClasses("secondary");
    protected readonly accountActive = "bg-primary text-on-primary";
    protected readonly accountIdle =
        "border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface";
    protected readonly linkClasses =
        "min-h-11 rounded px-gutter-sm font-label text-label-lg text-primary transition-colors duration-state-change " +
        "hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " +
        "active:scale-[0.98] motion-reduce:active:scale-100";

    protected readonly phone = injectIsPhone();
    protected readonly globalSearchClasses =
        "w-full min-h-11 rounded border border-outline-variant bg-surface-container-low py-gutter-sm pl-10 pr-gutter-md font-body text-body-md " +
        "text-on-surface placeholder:text-outline hover:border-outline focus:border-primary focus:outline-none focus:ring-0 " +
        "transition-colors duration-state-change";
    protected readonly searchId = `movement-search-${String(nextPanelId++)}`;
    protected readonly searchMax = SEARCH_MAX;
    protected readonly searchClasses =
        "w-full min-h-11 rounded border border-outline-variant bg-surface py-gutter-sm pl-10 pr-gutter-md font-body text-body-md " +
        "text-on-surface hover:border-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary " +
        "transition-colors duration-state-change";

    protected readonly open = signal(false);
    protected readonly searchText = signal("");
    private readonly animate = signal(false);
    private readonly typed = new Subject<string>();
    private pending = false;

    private readonly withAccounts = computed(() => this.accounts() !== null);
    protected readonly hiddenCount = computed(
        () => countHiddenFilters(this.filters()) + (this.withAccounts() && this.selectedIds().length > 0 ? 1 : 0),
    );
    protected readonly active = computed(
        () =>
            hasActiveFilters(this.filters()) ||
            (this.withAccounts() && (this.selectedIds().length > 0 || cleanSearch(this.query()) !== "")),
    );
    protected readonly range = computed(() => rangeError(this.filters()));
    protected readonly rangeErrors = computed(() => {
        const message = this.range();
        return message ? [{ kind: "range", message }] : [];
    });
    protected readonly panelClass = computed(() => paneClass(this.animate() ? "forward" : null));

    constructor() {
        this.typed
            .pipe(
                debounceTime(SEARCH_DELAY_MS),
                tap(() => {
                    this.pending = false;
                }),
                takeUntilDestroyed(inject(DestroyRef)),
            )
            .subscribe((text) => {
                const value = cleanSearch(text);
                if (value !== this.query()) {
                    this.searchChanged.emit(value);
                }
            });
        effect(() => {
            const query = this.query();
            untracked(() => {
                if (!this.pending && cleanSearch(this.searchText()) !== query) {
                    this.searchText.set(query);
                }
            });
        });
    }

    ngOnInit(): void {
        this.open.set(this.hiddenCount() > 0);
    }

    protected onSearch(event: Event): void {
        const text = (event.target as HTMLInputElement).value;
        this.searchText.set(text);
        this.pending = true;
        this.typed.next(text);
    }

    protected toggle(): void {
        this.animate.set(true);
        this.open.update((value) => !value);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }
}
