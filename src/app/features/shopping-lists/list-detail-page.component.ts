import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    PaginationComponent,
    SegmentedControlComponent,
    SkeletonComponent,
    ToastService,
    type SegmentedOption,
} from "@app/shared";
import { ItemFormComponent, type ItemFormOutcome } from "./item-form.component";
import { ItemRowComponent, type BuyRequest } from "./item-row.component";
import { ListSummaryComponent } from "./list-summary.component";
import { PurchaseDialogService } from "./purchase-dialog.component";
import { contextFor } from "./shopping-context";
import { ShoppingFrameComponent } from "./shopping-frame.component";
import { ShoppingMutations } from "./shopping-mutations.service";
import type { ShoppingListItem } from "./shopping-model";
import {
    clampPage,
    compradoOf,
    needsNormalizing,
    parseItemParams,
    serializeItemParams,
    type ItemParams,
    type ItemView,
} from "./shopping-params";
import { ListState } from "./shopping-state.service";
import { SHOPPING_TEXTS } from "./shopping-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-list-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        ItemFormComponent,
        ItemRowComponent,
        ListSummaryComponent,
        PaginationComponent,
        RouterLink,
        SegmentedControlComponent,
        ShoppingFrameComponent,
        SkeletonComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-shopping-frame
            [title]="title()"
            gate="none"
            [rosterGroupId]="groupId()"
            [busy]="state.busy()"
            [updatedAt]="state.receivedAt()"
            (refresh)="state.reloadAll()"
        >
            <ng-template>
                <div class="flex flex-col gap-gutter-lg">
                    <a
                        class="inline-flex min-h-11 w-fit items-center gap-gutter-xs font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        routerLink="/listas"
                        data-testid="back"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
                        {{ texts.detail.back }}
                    </a>

                    @if (state.header.state().status === "error") {
                        @if (denied()) {
                            <zx-empty-state
                                icon="lock"
                                [title]="texts.detail.accessLost"
                                [message]="texts.detail.accessLostMessage"
                                data-testid="access-lost"
                            >
                                <a [class]="secondaryClasses" routerLink="/listas">{{ texts.detail.backToLists }}</a>
                            </zx-empty-state>
                        } @else {
                            <zx-error-state
                                [compact]="true"
                                [error]="state.header.state().error"
                                (retry)="state.reload('header')"
                                data-testid="header-error"
                            />
                        }
                    } @else if (state.header.state().data; as list) {
                        <zx-list-summary [list]="list" />
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="limits-note">
                            {{ texts.notes.limits }}
                        </p>
                        @if (!isOpen()) {
                            <zx-alert variant="warning" icon="lock" data-testid="not-open-note">{{
                                texts.notes.notOpen
                            }}</zx-alert>
                        }
                    } @else {
                        <zx-skeleton kind="card" [rows]="2" />
                    }

                    <div class="grid empty:hidden" aria-live="polite">
                        @if (notice(); as message) {
                            <div class="zx-pane zx-pane-in-forward">
                                <div class="min-h-0">
                                    <zx-alert variant="warning" data-testid="notice">{{ message }}</zx-alert>
                                </div>
                            </div>
                        }
                    </div>
                    <p class="sr-only" role="status" data-testid="purchase-announce">{{ announcement() }}</p>

                    @if (showForm()) {
                        <zx-item-form [listId]="id()" (added)="onAdded($event)" (problem)="onProblem($event)" />
                    }

                    @if (!denied()) {
                        <section
                            class="flex flex-col gap-gutter-md"
                            [attr.aria-label]="texts.detail.itemsRegion"
                            [attr.aria-busy]="state.items.loading() ? 'true' : null"
                        >
                            <zx-segmented-control
                                [label]="texts.detail.itemsLabel"
                                [options]="viewOptions"
                                [value]="params().view"
                                (valueChange)="changeView($event)"
                            />
                            @if (state.items.state().status === "error") {
                                <zx-error-state
                                    [compact]="true"
                                    [error]="state.items.state().error"
                                    (retry)="state.reload('items')"
                                    data-testid="items-error"
                                />
                            } @else if (state.items.state().data; as page) {
                                @if (page.data.length === 0) {
                                    <zx-empty-state
                                        icon="shopping_basket"
                                        [title]="emptyTitle()"
                                        [message]="emptyMessage()"
                                    >
                                        @if (showForm() && params().view === "todos") {
                                            <button
                                                type="button"
                                                [class]="primaryClasses"
                                                data-testid="add-first"
                                                (click)="focusForm()"
                                            >
                                                {{ texts.detail.addFirst }}
                                            </button>
                                        }
                                    </zx-empty-state>
                                } @else {
                                    <ul
                                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                                        [attr.aria-label]="texts.detail.itemsRegion"
                                    >
                                        @for (item of page.data; track item.id; let index = $index) {
                                            <li
                                                class="zx-item-in rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                tabindex="-1"
                                                [id]="'item-' + item.id"
                                                [style.--zx-index]="stagger(index)"
                                            >
                                                <zx-item-row
                                                    [item]="item"
                                                    [canWrite]="canBuy()"
                                                    (buy)="onBuy($event)"
                                                />
                                            </li>
                                        }
                                    </ul>
                                    @if (page.totalPages > 1) {
                                        <zx-pagination
                                            [page]="page.page"
                                            [totalPages]="page.totalPages"
                                            [busy]="state.items.loading()"
                                            [label]="texts.detail.paginationLabel"
                                            (pageChange)="goToPage($event)"
                                        />
                                    }
                                }
                            } @else {
                                <zx-skeleton kind="list" [rows]="4" />
                            }
                        </section>
                    }
                </div>
            </ng-template>
        </zx-shopping-frame>
    `,
})
export class ListDetailPageComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly toast = inject(ToastService);
    private readonly mutations = inject(ShoppingMutations);
    private readonly purchaseDialog = inject(PurchaseDialogService);
    private readonly paramMap = toSignal(this.route.paramMap, { requireSync: true });
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly form = viewChild(ItemFormComponent);
    private dialogOpen = false;
    private pendingFocus = false;
    private verifying: string | null = null;

    protected readonly state = inject(ListState);
    protected readonly texts = SHOPPING_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly viewOptions: readonly SegmentedOption[] = (
        Object.keys(SHOPPING_TEXTS.detail.viewOptions) as ItemView[]
    ).map((value) => ({ value, label: SHOPPING_TEXTS.detail.viewOptions[value] }));
    protected readonly notice = signal<string | null>(null);
    protected readonly announcement = signal("");

    protected readonly id = computed(() => this.paramMap().get("id") ?? "");
    protected readonly params = computed(() => parseItemParams(this.query()));
    protected readonly list = computed(() => this.state.header.state().data);
    protected readonly groupId = computed(() => this.list()?.groupId ?? null);
    protected readonly title = computed(() => this.list()?.name ?? SHOPPING_TEXTS.detail.untitled);
    protected readonly isOpen = computed(() => this.list()?.status === "OPEN");
    protected readonly denied = computed(() => {
        const header = this.state.header.state();
        return (
            header.status === "error" && header.error instanceof ApiError && [403, 404].includes(header.error.status)
        );
    });
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.groupId()));
    protected readonly canBuy = computed(() => this.ctx().canWrite && this.isOpen());
    protected readonly showForm = computed(() => this.ctx().canWrite && this.isOpen());
    protected readonly emptyTitle = computed(() => {
        const view = this.params().view;
        return view === "pendientes"
            ? SHOPPING_TEXTS.detail.emptyPending
            : view === "comprados"
              ? SHOPPING_TEXTS.detail.emptyPurchased
              : SHOPPING_TEXTS.detail.emptyAll;
    });

    protected readonly emptyMessage = computed(() => {
        const view = this.params().view;
        return view === "pendientes"
            ? SHOPPING_TEXTS.detail.emptyPendingMessage
            : view === "comprados"
              ? SHOPPING_TEXTS.detail.emptyPurchasedMessage
              : SHOPPING_TEXTS.detail.emptyAllMessage;
    });

    constructor() {
        effect(() => {
            const id = this.id();
            untracked(() => {
                this.notice.set(null);
                this.announcement.set("");
                this.state.open(id);
            });
        });
        effect(() => {
            const params = this.params();
            this.id();
            untracked(() => {
                this.state.loadItems({ purchased: compradoOf(params.view), page: params.page });
            });
        });
        effect(() => {
            const params = this.params();
            const serialized = serializeItemParams(params);
            if (needsNormalizing(this.query(), serialized)) {
                untracked(() => {
                    void this.navigate(params, true);
                });
            }
        });
        effect(() => {
            const block = this.state.items.state();
            const params = this.params();
            if (block.status !== "ready" || block.data === null) {
                return;
            }
            const target = clampPage(params.page, block.data.totalPages);
            if (target !== params.page) {
                untracked(() => {
                    void this.navigate({ ...params, page: target }, true);
                });
            }
        });
        effect(() => {
            if (this.list() !== null && this.mutations.createdListId() === this.id()) {
                this.pendingFocus = true;
                untracked(() => {
                    this.mutations.consumeCreated(this.id());
                });
            }
        });
        effect(() => {
            const form = this.form();
            if (form !== undefined && this.pendingFocus) {
                this.pendingFocus = false;
                untracked(() => {
                    form.focus();
                });
            }
        });
        effect(() => {
            const block = this.state.items.state();
            if (this.verifying === null || block.status !== "ready" || block.data === null) {
                return;
            }
            const found = block.data.data.find((item) => item.id === this.verifying);
            untracked(() => {
                if (found?.status === "PURCHASED") {
                    this.notice.set(SHOPPING_TEXTS.errors.buyRegistered);
                }
                this.verifying = null;
            });
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected changeView(value: string): void {
        void this.navigate({ view: value as ItemView, page: 1 });
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    protected focusForm(): void {
        this.form()?.focus();
    }

    protected onAdded(item: ShoppingListItem): void {
        this.notice.set(null);
        this.state.appendItem(item);
        this.state.reloadHeader();
    }

    protected onProblem(problem: ItemFormOutcome): void {
        switch (problem) {
            case "missing":
                this.toast.show({ variant: "warning", message: SHOPPING_TEXTS.errors.listGone });
                void this.router.navigate(["/listas"]);
                return;
            case "unconfirmed":
                this.state.reload("items");
                return;
            default:
                this.state.reload("header");
        }
    }

    protected async onBuy(request: BuyRequest): Promise<void> {
        if (this.dialogOpen) {
            return;
        }
        this.dialogOpen = true;
        const listId = this.id();
        try {
            const result = await this.purchaseDialog.open({ listId, item: request.item });
            switch (result.kind) {
                case "purchased":
                    this.notice.set(null);
                    this.state.applyPurchased(result.item);
                    this.state.reloadHeader();
                    this.announcement.set(
                        SHOPPING_TEXTS.purchase.done(
                            result.item.name,
                            formatMoney(result.item.purchasedPriceInCents ?? 0),
                        ),
                    );
                    setTimeout(() => document.getElementById(`item-${result.item.id}`)?.focus());
                    return;
                case "stale":
                    this.notice.set(result.notice);
                    this.state.reload("items");
                    this.state.reload("header");
                    return;
                case "unconfirmed":
                    this.notice.set(SHOPPING_TEXTS.errors.buyUnconfirmed);
                    this.state.reload("items");
                    this.state.reload("header");
                    this.verifying = request.item.id;
                    return;
                case "closed":
                    return;
            }
        } finally {
            this.dialogOpen = false;
        }
    }

    private navigate(params: ItemParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeItemParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
