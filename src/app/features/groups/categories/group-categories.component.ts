import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    inject,
    Injector,
    input,
    signal,
    untracked,
    viewChild,
    type ElementRef,
} from "@angular/core";
import { ActivatedRoute } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { categoryIcon, ExpenseCategories } from "@app/core/expense-categories";
import {
    buttonClasses,
    ConfirmDialogService,
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    MovementsPagerComponent,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
} from "@app/shared";
import { CategoriesState } from "./categories-state.service";
import { CategoryDialogService } from "./category-dialog.component";
import type { Category } from "./category-model";
import { CategoryMutations } from "./category-mutations.service";
import { CATEGORY_LIMITS, CATEGORY_TEXTS } from "./category-texts";
import { describeApiError } from "@app/core/api";

export const CATEGORIES_FRAGMENT = "categorias";

const SEARCH_WAIT_MS = 300;
const MAX_STAGGER = 8;
const PILL =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function scrollToSection(target: HTMLElement): void {
    const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if ("scrollIntoView" in target) {
        target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    }
}

@Component({
    selector: "zx-group-categories",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DatePipe,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        SkeletonComponent,
        TextFieldComponent,
    ],
    providers: [CategoriesState],
    host: { class: "block" },
    template: `
        <div
            #anchor
            [id]="fragment"
            class="zx-item-in flex flex-col gap-gutter-lg"
            style="--zx-index: 2; scroll-margin-top: 5rem"
        >
            <section
                class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                [attr.aria-label]="texts.region"
                [attr.aria-busy]="state.list.loading() ? 'true' : null"
            >
                <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <h2 class="font-headline text-title-lg text-on-surface">{{ texts.listRegion }}</h2>
                    <div class="flex flex-wrap items-center gap-gutter-sm">
                        @if (state.list.state().data; as page) {
                            <span
                                class="font-label text-label-md text-on-surface-variant tabular-nums"
                                data-testid="total"
                                >{{ texts.total(page.total) }}</span
                            >
                        }
                        @if (isAdmin()) {
                            <button type="button" [class]="primaryPill" data-testid="new-category" (click)="create()">
                                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                                <span>{{ texts.newCategory }}</span>
                            </button>
                        }
                    </div>
                </div>
                <zx-text-field
                    type="search"
                    [label]="texts.searchLabel"
                    [placeholder]="texts.searchPlaceholder"
                    autocomplete="off"
                    [value]="search()"
                    [invalid]="tooLong()"
                    [touched]="tooLong()"
                    [errors]="tooLong() ? [{ kind: 'q', message: texts.searchTooLong }] : []"
                    (valueChange)="onSearch($event)"
                />
                @if (state.list.state().status === "error") {
                    <zx-error-state [compact]="true" [error]="state.list.state().error" (retry)="state.reload()" />
                } @else if (state.list.state().data; as page) {
                    @if (page.data.length === 0) {
                        <zx-empty-state icon="search_off" [title]="texts.empty" [message]="texts.emptyMessage">
                            @if (query() !== "") {
                                <button type="button" [class]="secondaryClasses" (click)="clearSearch()">
                                    {{ texts.clearSearch }}
                                </button>
                            }
                        </zx-empty-state>
                    } @else {
                        <ul
                            class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                            [attr.aria-label]="texts.listRegion"
                        >
                            @for (item of page.data; track item.id; let index = $index) {
                                <li
                                    class="zx-item-in flex flex-col gap-gutter-sm py-gutter-sm sm:flex-row sm:items-center sm:justify-between"
                                    [style.--zx-index]="stagger(index)"
                                    data-testid="category-row"
                                >
                                    <div class="flex min-w-0 items-center gap-gutter-md">
                                        <span
                                            class="material-symbols-outlined shrink-0 text-[20px] text-primary"
                                            aria-hidden="true"
                                            >{{ icon(item.name) }}</span
                                        >
                                        <div class="flex min-w-0 flex-col">
                                            <span
                                                class="font-label text-title-md text-on-surface [overflow-wrap:anywhere]"
                                                data-testid="category-name"
                                                >{{ item.name }}</span
                                            >
                                            <span
                                                class="font-label text-label-sm text-on-surface-variant tabular-nums"
                                                >{{ texts.created(item.createdAt | zxDate) }}</span
                                            >
                                        </div>
                                    </div>
                                    @if (isAdmin()) {
                                        <div class="flex shrink-0 flex-wrap gap-gutter-sm">
                                            <button
                                                type="button"
                                                [class]="outlineClasses"
                                                data-testid="rename"
                                                [attr.aria-label]="texts.rename + ' ' + item.name"
                                                [attr.aria-busy]="busyIds().has(item.id) ? 'true' : null"
                                                (click)="rename(item)"
                                            >
                                                {{ texts.rename }}
                                            </button>
                                            <button
                                                type="button"
                                                [class]="outlineClasses"
                                                data-testid="remove"
                                                [attr.aria-label]="texts.remove + ' ' + item.name"
                                                [attr.aria-busy]="busyIds().has(item.id) ? 'true' : null"
                                                (click)="remove(item)"
                                            >
                                                {{ texts.remove }}
                                            </button>
                                        </div>
                                    }
                                </li>
                            }
                        </ul>
                        @if (page.totalPages > 1) {
                            <zx-movements-pager
                                [page]="page.page"
                                [totalPages]="page.totalPages"
                                [label]="texts.paginationLabel"
                                (pageChange)="goToPage($event)"
                            />
                        }
                    }
                } @else {
                    <zx-skeleton kind="list" [rows]="4" />
                }
            </section>

            <div class="flex flex-col gap-gutter-xs">
                <p class="m-0 font-body text-body-md text-on-surface-variant" data-testid="shared-note">
                    {{ texts.sharedNote }}
                </p>
                @if (!isAdmin()) {
                    <div
                        class="flex items-center gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm"
                        data-testid="admin-note"
                    >
                        <span
                            class="material-symbols-outlined shrink-0 text-[18px] text-on-surface-variant"
                            aria-hidden="true"
                            >lock</span
                        >
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.adminOnly }}</span>
                    </div>
                }
            </div>
        </div>
    `,
})
export class GroupCategoriesComponent {
    private readonly auth = inject(AuthService);
    private readonly mutations = inject(CategoryMutations);
    private readonly dialog = inject(CategoryDialogService);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly catalog = inject(ExpenseCategories);
    private readonly anchor = viewChild.required<ElementRef<HTMLElement>>("anchor");
    private timer: ReturnType<typeof setTimeout> | null = null;

    // Lo que va encima de la sección ya tiene su alto definitivo.
    readonly contentAboveSettled = input(false);

    protected readonly state = inject(CategoriesState);
    protected readonly texts = CATEGORY_TEXTS;
    protected readonly fragment = CATEGORIES_FRAGMENT;
    protected readonly outlineClasses = `${PILL} border border-outline-variant bg-surface px-gutter-md text-on-surface hover:bg-surface-container`;
    protected readonly primaryPill = `${PILL} bg-primary px-gutter-lg text-on-primary hover:opacity-95`;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly search = signal("");
    protected readonly query = signal("");
    protected readonly page = signal(1);
    protected readonly busyIds = signal<ReadonlySet<string>>(new Set());
    protected readonly isAdmin = computed(() => this.auth.role() === "SYSTEM_ADMIN");
    protected readonly tooLong = computed(() => this.search().trim().length > CATEGORY_LIMITS.search);

    constructor() {
        effect(() => {
            const q = this.query();
            const page = this.page();
            untracked(() => {
                this.state.load({ page, q: q === "" ? null : q });
            });
        });
        effect(() => {
            const list = this.state.list.state();
            if (list.status !== "ready" || list.data === null) {
                return;
            }
            const last = Math.max(list.data.totalPages, 1);
            untracked(() => {
                if (this.page() > last) {
                    this.page.set(last);
                }
            });
        });
        inject(DestroyRef).onDestroy(() => {
            this.cancelWait();
        });
        if (inject(ActivatedRoute).snapshot.fragment === CATEGORIES_FRAGMENT) {
            this.revealWhenSettled();
        }
    }

    // Con esqueletos el documento es corto y el desplazamiento se recorta: espera a que todo resuelva.
    private revealWhenSettled(): void {
        const injector = inject(Injector);
        const watch = effect(() => {
            const { status } = this.state.list.state();
            if (!this.contentAboveSettled() || (status !== "ready" && status !== "error")) {
                return;
            }
            watch.destroy();
            afterNextRender(
                () => {
                    // La navegación deja la vista arriba: otra posición es que la persona ya se desplazó.
                    if (window.scrollY === 0) {
                        scrollToSection(this.anchor().nativeElement);
                    }
                },
                { injector },
            );
        });
    }

    protected icon(name: string): string {
        return categoryIcon(name);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    // La consulta se aplica tras una espera corta: cada tecla no dispara una petición.
    protected onSearch(value: string): void {
        this.search.set(value);
        this.cancelWait();
        if (this.tooLong()) {
            return;
        }
        this.timer = setTimeout(() => {
            this.timer = null;
            this.apply(value.trim());
        }, SEARCH_WAIT_MS);
    }

    protected goToPage(page: number): void {
        this.page.set(page);
    }

    protected clearSearch(): void {
        this.cancelWait();
        this.search.set("");
        this.apply("");
    }

    protected async create(): Promise<void> {
        const saved = await this.dialog.open({
            title: this.texts.createTitle,
            initial: "",
            submit: (name) => this.mutations.create(name),
        });
        if (saved) {
            this.afterWrite(this.texts.createdOk);
        }
    }

    protected async rename(category: Category): Promise<void> {
        if (this.busyIds().has(category.id)) {
            return;
        }
        this.mark(category.id, true);
        try {
            const saved = await this.dialog.open({
                title: this.texts.renameTitle,
                initial: category.name,
                submit: async (name) => {
                    const outcome = await this.mutations.rename(category.id, name);
                    if (outcome.kind === "missing") {
                        this.state.refreshSilently();
                        this.catalog.reload();
                    }
                    return outcome;
                },
            });
            if (saved) {
                this.afterWrite(this.texts.renamed);
            }
        } finally {
            this.mark(category.id, false);
        }
    }

    // El estado «ocupado» se fija antes del diálogo: un segundo toque no abre otra confirmación.
    protected async remove(category: Category): Promise<void> {
        if (this.busyIds().has(category.id)) {
            return;
        }
        this.mark(category.id, true);
        try {
            const confirmed = await this.confirm.confirm({
                title: this.texts.removeTitle(category.name),
                message: this.texts.removeMessage,
                confirmLabel: this.texts.removeConfirm,
                destructive: true,
            });
            if (!confirmed) {
                return;
            }
            const outcome = await this.mutations.remove(category.id);
            switch (outcome.kind) {
                case "ok":
                    this.afterWrite(this.texts.removed);
                    return;
                case "conflict":
                    this.toasts.show({ variant: "error", message: this.texts.inUse });
                    return;
                case "missing":
                    this.state.refreshSilently();
                    this.catalog.reload();
                    this.toasts.show({ variant: "warning", message: this.texts.gone });
                    return;
                case "limited":
                    this.toasts.show({ variant: "error", message: describeApiError(outcome.error) });
                    return;
                case "forbidden":
                    this.toasts.show({ variant: "error", message: this.texts.noPermission });
                    return;
                default:
                    this.toasts.show({ variant: "error", message: this.texts.failed });
            }
        } finally {
            this.mark(category.id, false);
        }
    }

    private apply(query: string): void {
        this.query.set(query);
        this.page.set(1);
    }

    private cancelWait(): void {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }

    private afterWrite(message: string): void {
        this.toasts.show({ variant: "success", message });
        this.state.refreshSilently();
        this.catalog.reload();
    }

    private mark(id: string, on: boolean): void {
        this.busyIds.update((set) => {
            const next = new Set(set);
            if (on) {
                next.add(id);
            } else {
                next.delete(id);
            }
            return next;
        });
    }
}
