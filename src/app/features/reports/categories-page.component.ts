import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { categoryIcon, ExpenseCategories } from "@app/core/expense-categories";
import {
    buttonClasses,
    ConfirmDialogService,
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
} from "@app/shared";
import { MovementsPagerComponent } from "../accounts/movements/movements-pager.component";
import { BudgetsOpeningComponent } from "./budgets-opening.component";
import { CategoriesState } from "./categories-state.service";
import { CategoryDialogService } from "./category-dialog.component";
import { CategoryMutations } from "./mutations.service";
import type { Category } from "./reports-model";
import {
    clampPage,
    needsNormalizing,
    parseCategoryParams,
    serializeCategoryParams,
    type CategoryParams,
} from "./reports-params";
import { REPORTS_LIMITS, REPORTS_TEXTS } from "./reports-texts";
import { OUTLINE_PILL, PAGE_HOST, PRIMARY_PILL } from "./reports-ui";

const SEARCH_WAIT_MS = 300;
const MAX_STAGGER = 8;

@Component({
    selector: "zx-categories-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BudgetsOpeningComponent,
        DatePipe,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: PAGE_HOST },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <zx-budgets-opening
                tab="categories"
                [title]="frame.categoriesTitle"
                [help]="frame.categoriesHelp"
                [tabsLabel]="texts.tabsLabel"
            >
                <button
                    type="button"
                    [class]="outlineClasses"
                    data-testid="refresh"
                    [attr.aria-busy]="state.busy() ? 'true' : null"
                    (click)="state.reload()"
                >
                    <span
                        class="material-symbols-outlined text-[18px]"
                        [class.animate-spin]="state.busy()"
                        [class.motion-reduce:animate-none]="state.busy()"
                        aria-hidden="true"
                        >refresh</span
                    >
                    <span>{{ refreshLabel }}</span>
                </button>
                @if (isAdmin()) {
                    <button type="button" [class]="primaryPill" data-testid="new-category" (click)="create()">
                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                        <span>{{ frame.newCategory }}</span>
                    </button>
                }
            </zx-budgets-opening>

            <section
                class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                [attr.aria-label]="texts.region"
                [attr.aria-busy]="state.list.loading() ? 'true' : null"
            >
                <div class="flex items-center justify-between gap-gutter-sm">
                    <h2 class="font-headline text-title-lg text-on-surface">{{ texts.listRegion }}</h2>
                    @if (state.list.state().data; as page) {
                        <span
                            class="font-label text-label-md text-on-surface-variant tabular-nums"
                            data-testid="total"
                            >{{ texts.total(page.total) }}</span
                        >
                    }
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
                            @if (params().q !== "") {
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
export class CategoriesPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly auth = inject(AuthService);
    private readonly mutations = inject(CategoryMutations);
    private readonly dialog = inject(CategoryDialogService);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly catalog = inject(ExpenseCategories);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private timer: ReturnType<typeof setTimeout> | null = null;

    protected readonly state = inject(CategoriesState);
    protected readonly texts = REPORTS_TEXTS.categories;
    protected readonly frame = REPORTS_TEXTS.frame;
    protected readonly refreshLabel = REPORTS_TEXTS.refresh;
    protected readonly outlineClasses = OUTLINE_PILL;
    protected readonly primaryPill = PRIMARY_PILL;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly search = signal(parseCategoryParams(this.query()).q);
    protected readonly busyIds = signal<ReadonlySet<string>>(new Set());
    protected readonly params = computed(() => parseCategoryParams(this.query()), {
        equal: (a, b) => a.q === b.q && a.page === b.page,
    });
    protected readonly isAdmin = computed(() => this.auth.role() === "HOUSEHOLD_ADMIN");
    protected readonly tooLong = computed(() => this.search().trim().length > REPORTS_LIMITS.search);

    constructor() {
        effect(() => {
            const { q, page } = this.params();
            untracked(() => {
                this.state.load({ page, q: q === "" || q.length > REPORTS_LIMITS.search ? null : q });
            });
        });
        effect(() => {
            const { q } = this.params();
            untracked(() => {
                if (q !== this.search().trim()) {
                    this.search.set(q);
                }
            });
        });
        effect(() => {
            const raw = this.query();
            const params = this.params();
            if (needsNormalizing(raw, serializeCategoryParams(params))) {
                untracked(() => {
                    void this.navigate(params, true);
                });
            }
        });
        effect(() => {
            const page = this.state.list.state();
            const params = this.params();
            if (page.status !== "ready" || page.data === null) {
                return;
            }
            const target = clampPage(params.page, page.data.totalPages);
            if (target !== params.page) {
                untracked(() => {
                    void this.navigate({ ...params, page: target }, true);
                });
            }
        });
    }

    protected icon(name: string): string {
        return categoryIcon(name);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    // La URL se actualiza tras una espera corta: cada tecla no dispara una consulta.
    protected onSearch(value: string): void {
        this.search.set(value);
        if (this.timer !== null) {
            clearTimeout(this.timer);
        }
        this.timer = setTimeout(() => {
            this.timer = null;
            void this.navigate({ q: value.trim(), page: 1 });
        }, SEARCH_WAIT_MS);
    }

    protected clearSearch(): void {
        this.search.set("");
        void this.navigate({ q: "", page: 1 });
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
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
                case "forbidden":
                    this.toasts.show({ variant: "error", message: this.texts.noPermission });
                    return;
                default:
                    this.toasts.show({ variant: "error", message: REPORTS_TEXTS.errors.generic });
            }
        } finally {
            this.mark(category.id, false);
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

    private navigate(params: CategoryParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeCategoryParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
