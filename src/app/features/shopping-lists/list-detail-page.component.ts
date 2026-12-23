import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
    viewChildren,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    HeaderContext,
    ToastService,
} from "@app/shared";
import { MovementsPagerComponent } from "../accounts/movements/movements-pager.component";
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
import { ShoppingSkeletonComponent } from "./shopping-skeleton.component";
import { SHOPPING_TEXTS } from "./shopping-texts";

const MAX_STAGGER = 8;
const TAB =
    "min-h-11 rounded-md px-gutter-md py-2 font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0";
const TAB_ACTIVE = "bg-surface text-on-surface shadow-sm";
const TAB_IDLE = "text-on-surface-variant hover:text-on-surface";
const TAB_PREFIX = "items-tab";
const PANEL_ID = "items-panel";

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
        MovementsPagerComponent,
        RouterLink,
        ShoppingFrameComponent,
        ShoppingSkeletonComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-shopping-frame
            kind="detail"
            [kicker]="kicker()"
            [title]="title()"
            gate="none"
            [rosterGroupId]="groupId()"
            [busy]="state.busy()"
            [updatedAt]="state.receivedAt()"
            (refresh)="state.reloadAll()"
        >
            <ng-template>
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
                    <p class="m-0 px-1 font-label text-label-md text-on-surface-variant" data-testid="limits-note">
                        {{ texts.notes.limits }}
                    </p>
                    @if (!isOpen()) {
                        <zx-alert variant="warning" icon="lock" data-testid="not-open-note">{{
                            texts.notes.notOpen
                        }}</zx-alert>
                    }
                } @else {
                    <zx-shopping-skeleton kind="summary" />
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
                        class="flex flex-col overflow-hidden rounded-lg border border-outline-variant bg-surface"
                        [attr.aria-label]="texts.detail.itemsRegion"
                        [attr.aria-busy]="state.items.loading() ? 'true' : null"
                    >
                        <div
                            class="grid grid-cols-3 border-b border-outline-variant bg-surface-container p-1"
                            role="tablist"
                            [attr.aria-label]="texts.detail.itemsLabel"
                        >
                            @for (option of viewOptions; track option.value) {
                                <button
                                    #tab
                                    type="button"
                                    role="tab"
                                    [id]="tabPrefix + '-' + option.value"
                                    [class]="tabClasses(option.value)"
                                    [attr.aria-selected]="option.value === params().view ? 'true' : 'false'"
                                    [attr.aria-controls]="panelId"
                                    [tabindex]="option.value === params().view ? 0 : -1"
                                    [attr.data-testid]="'view-' + option.value"
                                    (click)="changeView(option.value)"
                                    (keydown)="onTabKey($event, option.value)"
                                >
                                    {{ option.label }}
                                </button>
                            }
                        </div>
                        <div
                            role="tabpanel"
                            tabindex="-1"
                            [id]="panelId"
                            [attr.aria-labelledby]="tabPrefix + '-' + params().view"
                        >
                            @if (state.items.state().status === "error") {
                                <div class="p-gutter-md sm:p-gutter-lg">
                                    <zx-error-state
                                        [compact]="true"
                                        [error]="state.items.state().error"
                                        (retry)="state.reload('items')"
                                        data-testid="items-error"
                                    />
                                </div>
                            } @else if (state.items.state().data; as page) {
                                @if (page.data.length === 0) {
                                    <div class="p-gutter-md sm:p-gutter-lg">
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
                                    </div>
                                } @else {
                                    <ul
                                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                                        [attr.aria-label]="texts.detail.itemsRegion"
                                    >
                                        @for (item of page.data; track item.id; let index = $index) {
                                            <li
                                                class="zx-item-in min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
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
                                        <div
                                            class="flex justify-end border-t border-outline-variant p-gutter-md"
                                            data-testid="items-pager"
                                        >
                                            <zx-movements-pager
                                                [page]="page.page"
                                                [totalPages]="page.totalPages"
                                                [busy]="state.items.loading()"
                                                (pageChange)="goToPage($event)"
                                            />
                                        </div>
                                    }
                                }
                            } @else {
                                <zx-shopping-skeleton kind="rows" />
                            }
                        </div>
                    </section>
                }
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
    private readonly headerContext = inject(HeaderContext);
    private readonly active = inject(ActiveGroup);
    private readonly tabs = viewChildren<ElementRef<HTMLButtonElement>>("tab");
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
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly panelId = PANEL_ID;
    protected readonly viewOptions: readonly { value: ItemView; label: string }[] = (
        Object.keys(SHOPPING_TEXTS.detail.viewOptions) as ItemView[]
    ).map((value) => ({ value, label: SHOPPING_TEXTS.detail.viewOptions[value] }));
    protected readonly notice = signal<string | null>(null);
    protected readonly announcement = signal("");

    protected readonly id = computed(() => this.paramMap().get("id") ?? "");
    protected readonly params = computed(() => parseItemParams(this.query()));
    protected readonly list = computed(() => this.state.header.state().data);
    protected readonly groupId = computed(() => this.list()?.groupId ?? null);
    protected readonly title = computed(() => this.list()?.name ?? SHOPPING_TEXTS.detail.untitled);
    protected readonly kicker = computed(() => {
        const name = this.active.groups()?.find((group) => group.id === this.groupId())?.name;
        return name === undefined ? SHOPPING_TEXTS.kickerFallback : SHOPPING_TEXTS.kicker(name);
    });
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
        effect((onCleanup) => {
            onCleanup(
                this.headerContext.connect({
                    title: SHOPPING_TEXTS.detail.untitled,
                    backLabel: SHOPPING_TEXTS.detail.back,
                    backLink: "/listas",
                }),
            );
        });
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

    protected changeView(value: ItemView): void {
        void this.navigate({ view: value, page: 1 });
    }

    protected tabClasses(value: ItemView): string {
        return `${TAB} ${value === this.params().view ? TAB_ACTIVE : TAB_IDLE}`;
    }

    // Las pestañas activan al moverse con las flechas (patrón de pestañas con activación automática).
    protected onTabKey(event: KeyboardEvent, current: ItemView): void {
        const start = this.viewOptions.findIndex((option) => option.value === current);
        const last = this.viewOptions.length - 1;
        const next =
            event.key === "ArrowRight"
                ? (start + 1) % this.viewOptions.length
                : event.key === "ArrowLeft"
                  ? (start + last) % this.viewOptions.length
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? last
                      : null;
        if (next === null) {
            return;
        }
        event.preventDefault();
        this.changeView(this.viewOptions[next].value);
        this.tabs()[next].nativeElement.focus();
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
