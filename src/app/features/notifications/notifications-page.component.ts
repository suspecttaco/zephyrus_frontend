import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked, viewChild } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import {
    canMarkNotifications,
    groupNameOf,
    NoticeWatcher,
    NOTIFICATION_TEXTS,
    NotificationMutations,
    NOTIFICATIONS_PAGE_SIZE,
    UnreadCountService,
} from "@app/core/notifications";
import {
    AlertComponent,
    buttonClasses,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    PageHeaderComponent,
    PaginationComponent,
    SkeletonComponent,
    ValueFlashDirective,
    type ChipOption,
} from "@app/shared";
import { NotificationRowComponent } from "./notification-row.component";
import {
    clampPage,
    parseNotificationParams,
    serializeNotificationParams,
    STATE_FILTER,
    type NotificationParams,
    type StateParam,
} from "./notifications-params";
import { NotificationsState } from "./notifications-state.service";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-notifications-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        NotificationRowComponent,
        PageHeaderComponent,
        PaginationComponent,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    providers: [NotificationsState],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title">
            <button
                zxPageActions
                type="button"
                data-testid="refresh"
                [class]="secondaryClasses"
                [attr.aria-busy]="state.list.loading() ? 'true' : null"
                (click)="state.reload()"
            >
                <span
                    class="material-symbols-outlined text-title-md"
                    [class.animate-spin]="state.list.loading()"
                    [class.motion-reduce:animate-none]="state.list.loading()"
                    aria-hidden="true"
                    >refresh</span
                >
                {{ texts.refresh }}
            </button>
            @if (canMark()) {
                <button
                    zxPageActions
                    type="button"
                    data-testid="mark-all"
                    aria-describedby="mark-all-help"
                    [class]="primaryClasses"
                    [disabled]="!hasUnread() || mutations.markingAll()"
                    (click)="markAll()"
                >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">done_all</span>
                    {{ texts.markAll }}
                </button>
            }
        </zx-page-header>
        <p
            class="-mt-gutter-md m-0 text-body-md text-on-surface-variant"
            aria-live="polite"
            data-testid="summary"
            [zxValueFlash]="unreadCount()"
        >
            {{ texts.unreadSummary(unreadCount()) }}
        </p>
        @if (canMark()) {
            <p id="mark-all-help" class="-mt-gutter-md m-0 font-label text-label-md text-on-surface-variant">
                {{ texts.markAllHelp }}
            </p>
        } @else {
            <zx-alert variant="info" icon="visibility" data-testid="read-only-note">{{ texts.readerNote }}</zx-alert>
        }

        <zx-chip-group
            [label]="texts.stateLabel"
            [options]="stateOptions"
            [value]="params().state"
            (valueChange)="changeState($event)"
        />

        <div class="grid empty:hidden">
            @if (showNew()) {
                <div class="zx-pane zx-pane-in-forward">
                    <div class="min-h-0">
                        <zx-alert variant="info" icon="notifications_active" data-testid="new-notices">
                            <span class="flex flex-wrap items-center gap-gutter-sm">
                                {{ texts.newNotices(watcher.newSince()) }}
                                <button
                                    type="button"
                                    class="min-h-11 rounded px-gutter-sm font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    data-testid="show-new"
                                    (click)="showAll()"
                                >
                                    {{ texts.showNew }}
                                </button>
                            </span>
                        </zx-alert>
                    </div>
                </div>
            }
        </div>

        <section aria-labelledby="notifications-heading" [attr.aria-busy]="state.list.loading()">
            <h2 #heading id="notifications-heading" tabindex="-1" class="sr-only focus:outline-none">
                {{ texts.listRegion }}
            </h2>
            @if (state.list.state().status === "error") {
                <zx-error-state [error]="state.list.state().error" (retry)="state.load(query())" />
            } @else if (state.list.state().data; as page) {
                <div class="grid empty:hidden">
                    @if (state.reloadFailed() !== null) {
                        <div class="zx-pane zx-pane-in-forward">
                            <div class="min-h-0 pb-gutter-md">
                                <zx-alert variant="warning" data-testid="reload-failed">
                                    <span class="flex flex-wrap items-center gap-gutter-sm">
                                        {{ texts.reloadFailed }}
                                        <button
                                            type="button"
                                            class="min-h-11 rounded px-gutter-sm font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            data-testid="reload-retry"
                                            (click)="state.reload()"
                                        >
                                            {{ texts.retry }}
                                        </button>
                                    </span>
                                </zx-alert>
                            </div>
                        </div>
                    }
                </div>
                @if (page.data.length === 0) {
                    @if (params().state !== "todas") {
                        <zx-empty-state
                            icon="filter_alt_off"
                            [title]="emptyFilteredTitle()"
                            [message]="texts.emptyFilteredMessage"
                        >
                            <button type="button" [class]="secondaryClasses" (click)="changeState('todas')">
                                {{ texts.clearFilter }}
                            </button>
                        </zx-empty-state>
                    } @else {
                        <zx-empty-state
                            icon="notifications"
                            [title]="texts.emptyTitle"
                            [message]="texts.emptyMessage"
                        />
                    }
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.listRegion"
                    >
                        @for (item of page.data; track item.id; let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                <zx-notification-row
                                    [notification]="item"
                                    [canMark]="canMark()"
                                    [groupName]="groupName(item.groupId)"
                                />
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <zx-pagination
                            class="mt-gutter-lg"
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
    `,
})
export class NotificationsPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly auth = inject(AuthService);
    private readonly active = inject(ActiveGroup);
    private readonly unread = inject(UnreadCountService);
    private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private focusOnArrival = false;

    protected readonly state = inject(NotificationsState);
    protected readonly watcher = inject(NoticeWatcher);
    protected readonly mutations = inject(NotificationMutations);
    protected readonly texts = NOTIFICATION_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly stateOptions: readonly ChipOption[] = (
        Object.keys(NOTIFICATION_TEXTS.stateOptions) as StateParam[]
    ).map((value) => ({ value, label: NOTIFICATION_TEXTS.stateOptions[value] }));

    protected readonly params = computed(() => parseNotificationParams(this.queryParams()));
    protected readonly query = computed(() => ({
        leida: STATE_FILTER[this.params().state],
        page: this.params().page,
        limit: NOTIFICATIONS_PAGE_SIZE,
    }));
    protected readonly canMark = computed(() => canMarkNotifications(this.auth.role()));
    protected readonly unreadCount = computed(() => this.unread.count() ?? 0);
    protected readonly hasUnread = computed(() => this.unreadCount() > 0);
    protected readonly showNew = computed(() => this.watcher.newSince() > 0 && this.params().page === 1);
    protected readonly emptyFilteredTitle = computed(() => {
        const state = this.params().state;
        return NOTIFICATION_TEXTS.emptyFilteredTitle(state === "leidas" ? "leidas" : "sin-leer");
    });

    constructor() {
        effect(() => {
            const query = this.query();
            untracked(() => {
                this.state.load(query);
            });
        });
        effect(() => {
            const current = this.state.list.state();
            const params = this.params();
            if (current.status !== "ready" || current.data === null) {
                return;
            }
            const target = clampPage(params.page, current.data.totalPages);
            untracked(() => {
                if (target !== params.page) {
                    void this.navigate({ ...params, page: target }, true);
                    return;
                }
                if (params.page === 1) {
                    this.watcher.acknowledge();
                }
                if (this.focusOnArrival) {
                    this.focusOnArrival = false;
                    queueMicrotask(() => {
                        this.heading()?.nativeElement.focus();
                    });
                }
            });
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected groupName(groupId: string | null): string | null {
        return groupNameOf(groupId, this.active.groups());
    }

    protected changeState(value: string): void {
        void this.navigate({ state: value as StateParam, page: 1 });
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.navigate({ ...this.params(), page });
    }

    protected showAll(): void {
        this.watcher.acknowledge();
        this.state.refresh();
    }

    protected markAll(): void {
        void this.mutations.markAll();
    }

    private navigate(params: NotificationParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeNotificationParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
