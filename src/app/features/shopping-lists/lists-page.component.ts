import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked, viewChildren } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory, GroupPanelLink } from "@app/core/groups";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatTime,
    HeaderContext,
    MovementsPagerComponent,
} from "@app/shared";
import { ListCardComponent } from "./list-card.component";
import { NewListDialogService } from "./new-list-dialog.component";
import type { ShoppingListStatus } from "./shopping-model";
import { contextFor } from "./shopping-context";
import { ShoppingFrameComponent } from "./shopping-frame.component";
import { ShoppingSkeletonComponent } from "./shopping-skeleton.component";
import { clampPage, needsNormalizing, parseListParams, serializeListParams, type ListParams } from "./shopping-params";
import { ListsState } from "./shopping-state.service";
import { SHOPPING_TEXTS } from "./shopping-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

const MAX_STAGGER = 8;
const CHIP =
    "min-h-11 shrink-0 whitespace-nowrap rounded-full px-gutter-md font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0 md:py-1.5";
const CHIP_ACTIVE = "bg-primary-container text-on-primary-container";
const CHIP_IDLE = "border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface";

@Component({
    selector: "zx-lists-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        EmptyStateComponent,
        ErrorStateComponent,
        ListCardComponent,
        MovementsPagerComponent,
        ShoppingFrameComponent,
        ShoppingSkeletonComponent,
        LimitNoticeComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-shopping-frame
            kind="index"
            [kicker]="kicker()"
            [title]="texts.title"
            gate="household"
            [rosterGroupId]="active.activeId()"
            [busy]="state.busy()"
            [showNewList]="true"
            [newListBlockedBy]="listsLimit.blockedBy()"
            (refresh)="state.reload()"
            (newList)="create()"
        >
            <ng-template>
                <zx-limit-notice [usage]="listsLimit" />
                <section class="flex flex-col gap-gutter-md" [attr.aria-label]="texts.index.filtersRegion">
                    <div
                        class="flex flex-col gap-gutter-xs text-on-surface-variant sm:flex-row sm:items-center sm:justify-between"
                        aria-live="polite"
                    >
                        <span class="font-body text-body-md" data-testid="refresh-help">{{ texts.refreshHelp }}</span>
                        @if (updated(); as time) {
                            <span class="font-mono text-label-md font-normal tabular-nums" data-testid="updated-at">{{
                                texts.updatedAt(time)
                            }}</span>
                        }
                    </div>
                    <div
                        class="flex flex-wrap items-center gap-gutter-xs"
                        role="group"
                        [attr.aria-label]="texts.index.statusLabel"
                    >
                        @for (option of statusOptions; track option.value) {
                            <button
                                #chip
                                type="button"
                                [class]="chipClasses(option.value)"
                                [attr.aria-pressed]="option.value === current() ? 'true' : 'false'"
                                [attr.data-testid]="'status-' + option.value"
                                (click)="changeStatus(option.value)"
                                (keydown)="onChipKey($event, option.value)"
                            >
                                {{ option.label }}
                            </button>
                        }
                    </div>
                </section>
                <section
                    class="flex flex-col gap-gutter-md"
                    [attr.aria-label]="texts.index.listRegion"
                    [attr.aria-busy]="state.lists.loading() ? 'true' : null"
                >
                    @if (state.lists.state().status === "error") {
                        <zx-error-state [compact]="true" [error]="state.lists.state().error" (retry)="state.reload()" />
                    } @else if (state.lists.state().data; as page) {
                        @if (page.data.length === 0) {
                            @if (params().status !== null) {
                                <zx-empty-state
                                    icon="filter_alt_off"
                                    [title]="texts.index.emptyFilteredTitle"
                                    [message]="texts.index.emptyFilteredMessage"
                                >
                                    <button type="button" [class]="secondaryClasses" (click)="changeStatus('todas')">
                                        {{ texts.index.clearFilter }}
                                    </button>
                                </zx-empty-state>
                            } @else {
                                <zx-empty-state
                                    icon="shopping_cart"
                                    [title]="texts.index.emptyTitle"
                                    [message]="texts.index.emptyMessage"
                                >
                                    @if (ctx().canWrite) {
                                        <button
                                            type="button"
                                            [class]="primaryClasses"
                                            [class.zx-limit-blocked]="listsLimit.full()"
                                            [attr.aria-disabled]="listsLimit.full() ? 'true' : null"
                                            [attr.aria-describedby]="listsLimit.blockedBy()"
                                            data-testid="create-first"
                                            (click)="listsLimit.full() || create()"
                                        >
                                            {{ texts.index.createFirst }}
                                        </button>
                                    }
                                </zx-empty-state>
                            }
                        } @else {
                            <ul
                                class="zx-content-in m-0 grid list-none grid-cols-1 gap-gutter-md p-0 md:grid-cols-2"
                                [attr.aria-label]="texts.index.listRegion"
                            >
                                @for (list of page.data; track list.id; let index = $index) {
                                    <li class="zx-item-in min-w-0" [style.--zx-index]="stagger(index)">
                                        <zx-list-card [list]="list" />
                                    </li>
                                }
                            </ul>
                            @if (page.totalPages > 1) {
                                <div class="flex justify-end" data-testid="lists-pager">
                                    <zx-movements-pager
                                        [page]="page.page"
                                        [totalPages]="page.totalPages"
                                        [busy]="state.lists.loading()"
                                        (pageChange)="goToPage($event)"
                                    />
                                </div>
                            }
                        }
                    } @else {
                        <zx-shopping-skeleton kind="cards" />
                    }
                </section>
            </ng-template>
        </zx-shopping-frame>
    `,
})
export class ListsPageComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly dialog = inject(NewListDialogService);
    private readonly headerContext = inject(HeaderContext);
    private readonly panel = inject(GroupPanelLink);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly chips = viewChildren<ElementRef<HTMLButtonElement>>("chip");

    protected readonly state = inject(ListsState);
    protected readonly active = inject(ActiveGroup);
    protected readonly texts = SHOPPING_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly statusOptions: readonly { value: string; label: string }[] = (
        Object.keys(SHOPPING_TEXTS.index.statusOptions) as (keyof typeof SHOPPING_TEXTS.index.statusOptions)[]
    ).map((value) => ({ value, label: SHOPPING_TEXTS.index.statusOptions[value] }));
    protected readonly params = computed(() => parseListParams(this.query()));
    protected readonly current = computed(() => this.params().status ?? "todas");
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly kicker = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? SHOPPING_TEXTS.kickerFallback : SHOPPING_TEXTS.kicker(name);
    });
    protected readonly updated = computed(() => {
        const at = this.state.receivedAt();
        return at === null ? null : formatTime(at);
    });

    protected readonly listsLimit = limitUsage({
        resources: ["shopping_lists"],
        groupId: () => this.active.activeId(),
        enabled: () => this.ctx().canWrite,
    });

    constructor() {
        effect((onCleanup) => {
            onCleanup(
                this.headerContext.connect({
                    title: SHOPPING_TEXTS.shellTitle,
                    backLabel: SHOPPING_TEXTS.backToHome,
                    backLink: this.panel.url(),
                }),
            );
        });
        effect(() => {
            const id = this.active.activeId();
            const params = this.params();
            if (this.active.status() !== "ready" || id === null) {
                return;
            }
            untracked(() => {
                this.state.load({ status: params.status, page: params.page });
            });
        });
        effect(() => {
            const params = this.params();
            const source = this.query();
            const serialized = serializeListParams(params);
            if (needsNormalizing(source, serialized)) {
                untracked(() => {
                    void this.navigate(params, true);
                });
            }
        });
        effect(() => {
            const block = this.state.lists.state();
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
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected changeStatus(value: string): void {
        const status = value === "todas" ? null : (value as ShoppingListStatus);
        void this.navigate({ status, page: 1 });
    }

    protected chipClasses(value: string): string {
        return `${CHIP} ${value === this.current() ? CHIP_ACTIVE : CHIP_IDLE}`;
    }

    protected onChipKey(event: KeyboardEvent, current: string): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) {
            return;
        }
        event.preventDefault();
        const count = this.statusOptions.length;
        const index = this.statusOptions.findIndex((option) => option.value === current);
        this.chips()[(index + step + count) % count].nativeElement.focus();
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    // El hogar se fija al abrir el diálogo: si cambia a mitad de vuelo, la lista nueva no toca el otro hogar.
    protected create(): void {
        const groupId = this.active.activeId();
        if (groupId !== null) {
            void this.dialog.open(groupId).then((result) => {
                if (result === "review") {
                    this.state.reload();
                }
            });
        }
    }

    private navigate(params: ListParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeListParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
