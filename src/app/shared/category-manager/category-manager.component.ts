import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    Injector,
    input,
    signal,
    untracked,
    viewChild,
    type AnimationCallbackEvent,
    type ElementRef,
} from "@angular/core";
import { describeApiError, type LimitedResource } from "@app/core/api";
import {
    Categories,
    categoryIcon,
    matches,
    nameOf,
    scopeKey,
    type Category,
    type CategoryScope,
} from "@app/core/categories";
import { limitUsage } from "@app/core/limits/limit-usage";
import { buttonClasses } from "../button/button.component";
import { ConfirmDialogService } from "../dialog/confirm-dialog.service";
import { DisclosureComponent } from "../disclosure/disclosure.component";
import { TextFieldComponent } from "../form-field/text-field.component";
import { LimitNoticeComponent } from "../limit-notice/limit-notice.component";
import { leaveItem } from "../overlay/pane-animation";
import { EmptyStateComponent } from "../states/empty-state.component";
import { ErrorStateComponent } from "../states/error-state.component";
import { SkeletonComponent } from "../states/skeleton.component";
import { ToastService } from "../toast/toast.service";
import { CategoryDialogService } from "./category-dialog.component";
import { CategoryMutations, type CategoryOutcome } from "./category-mutations.service";
import { CATEGORY_TEXTS } from "./category-texts";

const MAX_STAGGER = 8;
const PILL =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-disabled:cursor-not-allowed aria-disabled:bg-surface-container aria-disabled:text-on-surface-variant";

@Component({
    selector: "zx-category-manager",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DisclosureComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        LimitNoticeComponent,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface"
            [class]="look() === 'profile' ? 'p-5 sm:p-gutter-lg' : 'p-gutter-lg'"
            [attr.aria-label]="regionLabel()"
            [attr.aria-busy]="list().status === 'loading' ? 'true' : null"
        >
            <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2
                    #heading
                    tabindex="-1"
                    class="font-headline text-title-lg text-on-surface"
                    [class]="look() === 'profile' ? 'sm:font-title sm:text-title-md' : ''"
                >
                    {{ texts.listRegion }}
                </h2>
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    @if (list().status === "ready") {
                        <span
                            class="font-label text-label-md text-on-surface-variant tabular-nums"
                            data-testid="total"
                            >{{ texts.total(active().length) }}</span
                        >
                    }
                    @if (canWrite()) {
                        <button
                            type="button"
                            [class]="primaryPill"
                            data-testid="new-category"
                            [attr.aria-disabled]="createBlockedBy() ? 'true' : null"
                            [attr.aria-describedby]="createBlockedBy()"
                            (click)="create()"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                            <span>{{ texts.newCategory }}</span>
                        </button>
                    }
                </div>
            </div>
            @if (description(); as text) {
                <p class="m-0 text-body-md text-on-surface-variant text-pretty">{{ text }}</p>
            }
            @if (canWrite()) {
                <zx-limit-notice [usage]="activeLimit()" />
                <zx-limit-notice [usage]="totalLimit()" />
            }
            <zx-text-field
                type="search"
                [label]="texts.searchLabel"
                [placeholder]="texts.searchPlaceholder"
                autocomplete="off"
                [value]="search()"
                (valueChange)="search.set($event)"
            />
            @if (list().status === "error") {
                <zx-error-state [compact]="true" [error]="list().error" (retry)="reload()" />
            } @else if (list().status === "ready") {
                @if (shown().length === 0) {
                    <zx-empty-state icon="search_off" [title]="texts.empty" [message]="texts.emptyMessage">
                        @if (search() !== "") {
                            <button type="button" [class]="secondaryClasses" (click)="search.set('')">
                                {{ texts.clearSearch }}
                            </button>
                        }
                    </zx-empty-state>
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.listRegion"
                    >
                        @for (item of shown(); track item.id; let index = $index) {
                            <li
                                class="zx-item-in flex items-center justify-between gap-gutter-sm py-gutter-sm"
                                [style.--zx-index]="stagger(index)"
                                (animate.leave)="leave($event)"
                                [attr.data-row]="rowKey(item.id, false)"
                                data-testid="category-row"
                            >
                                <div class="flex min-w-0 items-center gap-gutter-md">
                                    <span
                                        class="material-symbols-outlined shrink-0 text-[20px] text-primary"
                                        aria-hidden="true"
                                        >{{ icon(item.id) }}</span
                                    >
                                    <span
                                        class="min-w-0 font-label text-title-md text-on-surface [overflow-wrap:anywhere]"
                                        data-testid="category-name"
                                        >{{ item.name }}</span
                                    >
                                </div>
                                @if (canWrite()) {
                                    <div class="flex shrink-0 gap-gutter-sm">
                                        <button
                                            type="button"
                                            [class]="rowClasses"
                                            data-testid="rename"
                                            [attr.aria-label]="texts.rename + ' ' + item.name"
                                            [attr.aria-busy]="busyIds().has(item.id) ? 'true' : null"
                                            (click)="rename(item)"
                                        >
                                            <span class="flex sm:hidden"
                                                ><span class="material-symbols-outlined text-[18px]" aria-hidden="true"
                                                    >edit</span
                                                ></span
                                            >
                                            <span class="max-sm:sr-only">{{ texts.rename }}</span>
                                        </button>
                                        @if (!item.protected) {
                                            <button
                                                type="button"
                                                [class]="rowClasses"
                                                data-testid="remove"
                                                [attr.aria-label]="texts.remove + ' ' + item.name"
                                                [attr.aria-busy]="busyIds().has(item.id) ? 'true' : null"
                                                (click)="remove(item)"
                                            >
                                                <span class="flex sm:hidden"
                                                    ><span
                                                        class="material-symbols-outlined text-[18px]"
                                                        aria-hidden="true"
                                                        >delete</span
                                                    ></span
                                                >
                                                <span class="max-sm:sr-only">{{ texts.remove }}</span>
                                            </button>
                                        }
                                    </div>
                                }
                            </li>
                        }
                    </ul>
                }
                @if (canWrite() && archived().length > 0) {
                    <zx-disclosure [label]="texts.archived(archived().length)" data-testid="archived">
                        <ul class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                            @for (item of archived(); track item.id) {
                                <li
                                    class="flex flex-col gap-gutter-sm py-gutter-sm sm:flex-row sm:items-center sm:justify-between"
                                    (animate.leave)="leave($event)"
                                    [attr.data-row]="rowKey(item.id, true)"
                                    data-testid="archived-row"
                                >
                                    <div class="flex min-w-0 items-center gap-gutter-md">
                                        <span
                                            class="material-symbols-outlined shrink-0 text-[20px] text-on-surface-variant"
                                            aria-hidden="true"
                                            >{{ icon(item.id) }}</span
                                        >
                                        <span
                                            class="min-w-0 font-label text-title-md text-on-surface-variant [overflow-wrap:anywhere]"
                                            >{{ item.name }}</span
                                        >
                                    </div>
                                    <button
                                        type="button"
                                        class="shrink-0 self-start sm:self-auto"
                                        [class]="outlineClasses"
                                        data-testid="restore"
                                        [attr.aria-label]="texts.restore + ' ' + item.name"
                                        [attr.aria-busy]="busyIds().has(item.id) ? 'true' : null"
                                        [attr.aria-disabled]="activeLimit().blockedBy() ? 'true' : null"
                                        [attr.aria-describedby]="activeLimit().blockedBy()"
                                        (click)="restore(item)"
                                    >
                                        {{ texts.restore }}
                                    </button>
                                </li>
                            }
                        </ul>
                    </zx-disclosure>
                }
            } @else {
                <zx-skeleton kind="list" [rows]="4" />
            }
        </section>
    `,
})
export class CategoryManagerComponent {
    private readonly categories = inject(Categories);
    private readonly mutations = inject(CategoryMutations);
    private readonly dialog = inject(CategoryDialogService);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private readonly heading = viewChild.required<ElementRef<HTMLElement>>("heading");

    readonly scope = input.required<CategoryScope>();
    readonly canWrite = input(false);
    readonly regionLabel = input.required<string>();
    readonly description = input<string>();
    readonly look = input<"group" | "profile">("group");

    protected readonly texts = CATEGORY_TEXTS;
    protected readonly outlineClasses = `${PILL} border border-outline-variant bg-surface px-gutter-md text-on-surface hover:bg-surface-container`;
    protected readonly rowClasses = `${this.outlineClasses} max-sm:min-w-11 max-sm:px-0`;
    protected readonly primaryPill = `${PILL} bg-primary px-gutter-lg text-on-primary hover:opacity-95`;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly search = signal("");
    protected readonly busyIds = signal<ReadonlySet<string>>(new Set());
    protected readonly list = computed(() => this.categories.state(this.scope()));
    protected readonly active = computed(() => this.list().items.filter((item) => !item.archived));
    protected readonly archived = computed(() => this.list().items.filter((item) => item.archived));
    protected readonly shown = computed(() => this.active().filter((item) => matches(item.name, this.search())));

    // Los recursos con tope son fijos por ámbito y la entrada llega después de construir.
    private readonly householdActive = this.usage("household", "household_categories", true);
    private readonly householdTotal = this.usage("household", "household_categories_total");
    private readonly personalActive = this.usage("personal", "personal_categories", true);
    private readonly personalTotal = this.usage("personal", "personal_categories_total");
    protected readonly activeLimit = computed(() =>
        this.scope().kind === "household" ? this.householdActive : this.personalActive,
    );
    protected readonly totalLimit = computed(() =>
        this.scope().kind === "household" ? this.householdTotal : this.personalTotal,
    );
    protected readonly createBlockedBy = computed(
        () => this.activeLimit().blockedBy() ?? this.totalLimit().blockedBy(),
    );

    constructor() {
        const key = computed(() => scopeKey(this.scope()));
        effect(() => {
            key();
            untracked(() => {
                this.search.set("");
                this.categories.load(this.scope());
            });
        });
    }

    protected icon(id: string): string {
        return categoryIcon(id);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected rowKey(id: string, archived: boolean): string {
        return `${archived ? "archived" : "active"}:${id}`;
    }

    protected reload(): void {
        void this.categories.refresh(this.scope());
    }

    protected async create(): Promise<void> {
        if (this.createBlockedBy() !== null) {
            return;
        }
        const scope = this.scope();
        await this.openDialog(scope, {
            title: this.texts.createTitle,
            initial: "",
            submit: (name) => this.mutations.create(scope, name),
            saved: this.texts.createdOk,
        });
    }

    protected async rename(category: Category): Promise<void> {
        if (this.busyIds().has(category.id)) {
            return;
        }
        this.mark(category.id, true);
        const scope = this.scope();
        try {
            await this.openDialog(scope, {
                title: this.texts.renameTitle,
                initial: category.name,
                submit: async (name) => {
                    const outcome = await this.mutations.rename(scope, category.id, name);
                    if (outcome.kind === "missing") {
                        void this.categories.refresh(scope);
                    }
                    return outcome;
                },
                saved: this.texts.renamed,
            });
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
        const scope = this.scope();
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
            const outcome = await this.mutations.remove(scope, category.id);
            await this.conclude(scope, outcome, this.texts.removed, { id: category.id, archived: false });
        } finally {
            this.mark(category.id, false);
        }
    }

    protected async restore(category: Category): Promise<void> {
        if (this.busyIds().has(category.id) || this.activeLimit().blockedBy() !== null) {
            return;
        }
        this.mark(category.id, true);
        const scope = this.scope();
        try {
            const outcome = await this.mutations.restore(scope, category.id);
            await this.conclude(scope, outcome, this.texts.restored, { id: category.id, archived: true });
        } finally {
            this.mark(category.id, false);
        }
    }

    private usage(kind: CategoryScope["kind"], resource: LimitedResource, writes = false) {
        return limitUsage({
            resources: [resource],
            groupId: () => {
                const scope = this.scope();
                return scope.kind === "household" ? scope.groupId : null;
            },
            enabled: () => this.canWrite() && this.scope().kind === kind,
            writes,
        });
    }

    private async openDialog(
        scope: CategoryScope,
        options: {
            title: string;
            initial: string;
            submit: (name: string) => Promise<CategoryOutcome<Category>>;
            saved: string;
        },
    ): Promise<void> {
        const result = await this.dialog.open({
            title: options.title,
            initial: options.initial,
            submit: options.submit,
            restore: async (id) => {
                const outcome = await this.mutations.restore(scope, id);
                if (outcome.kind === "missing") {
                    void this.categories.refresh(scope);
                }
                return outcome;
            },
            nameOf: (id) => nameOf(this.categories.state(scope).items, id),
        });
        if (result !== null) {
            await this.afterWrite(scope, result === "restored" ? this.texts.restored : options.saved);
        }
    }

    private async conclude(
        scope: CategoryScope,
        outcome: CategoryOutcome<unknown>,
        saved: string,
        row: { id: string; archived: boolean },
    ): Promise<void> {
        switch (outcome.kind) {
            case "ok":
                await this.afterWrite(scope, saved, row);
                return;
            case "in_use":
                this.fail(this.texts.inUse(scope.kind, outcome.count));
                return;
            case "protected":
                this.fail(this.texts.protected);
                return;
            case "missing":
                this.toasts.show({ variant: "warning", message: this.texts.gone });
                await this.categories.refresh(scope);
                this.rescueFocus(scope, row);
                return;
            case "forbidden":
                this.fail(this.texts.noPermission);
                return;
            case "limited":
            case "throttled":
                this.fail(describeApiError(outcome.error));
                return;
            default:
                this.fail(this.texts.failed);
        }
    }

    private fail(message: string): void {
        this.toasts.show({ variant: "error", message });
    }

    private async afterWrite(
        scope: CategoryScope,
        message: string,
        row: { id: string; archived: boolean } | null = null,
    ): Promise<void> {
        this.toasts.show({ variant: "success", message });
        await this.categories.refresh(scope);
        this.rescueFocus(scope, row);
    }

    // La fila que se va sigue conectada mientras dura su salida: no basta con mirar si el foco quedó huérfano.
    private rescueFocus(scope: CategoryScope, row: { id: string; archived: boolean } | null): void {
        const leaving =
            row !== null &&
            !this.categories.state(scope).items.some((item) => item.id === row.id && item.archived === row.archived)
                ? this.rowKey(row.id, row.archived)
                : null;
        afterNextRender(
            () => {
                const focused = document.activeElement;
                const orphan = focused === null || focused === document.body || !focused.isConnected;
                if (
                    orphan ||
                    (leaving !== null && focused.closest("[data-row]")?.getAttribute("data-row") === leaving)
                ) {
                    this.heading().nativeElement.focus();
                }
            },
            { injector: this.injector },
        );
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
