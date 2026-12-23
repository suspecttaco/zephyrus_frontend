import { DIALOG_DATA } from "@angular/cdk/dialog";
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
} from "@angular/core";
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
    ErrorStateComponent,
    ModalFrameComponent,
    SkeletonComponent,
    type ModalData,
} from "@app/shared";
import { MovementsPagerComponent } from "../accounts/movements/movements-pager.component";
import { NotificationRowComponent } from "./notification-row.component";
import { clampPage, parseNotificationParams, STATE_FILTER, type StateParam } from "./notifications-params";
import { NotificationsState } from "./notifications-state.service";

const MAX_STAGGER = 8;
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const ACTION = `inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full px-gutter-md font-label text-label-md transition duration-state-change sm:min-h-10 disabled:opacity-60 ${FOCUS}`;
const CHIP = `min-h-11 rounded-full px-gutter-md font-label text-label-md transition duration-state-change sm:min-h-9 ${FOCUS}`;
const LINK = `min-h-11 rounded-full px-gutter-sm font-label text-label-lg text-primary hover:underline ${FOCUS}`;

@Component({
    selector: "zx-notifications-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ErrorStateComponent,
        ModalFrameComponent,
        MovementsPagerComponent,
        NotificationRowComponent,
        SkeletonComponent,
    ],
    providers: [NotificationsState],
    host: { class: "block" },
    template: `
        <zx-modal-frame
            [session]="session"
            [title]="texts.title"
            [subtitle]="subtitle()"
            [stacked]="true"
            [flush]="true"
        >
            <button
                zxModalActions
                type="button"
                data-testid="refresh"
                [class]="refreshClasses"
                [attr.aria-busy]="state.list.loading() ? 'true' : null"
                (click)="state.reload()"
            >
                <span
                    class="material-symbols-outlined text-[16px]"
                    [class.animate-spin]="state.list.loading()"
                    [class.motion-reduce:animate-none]="state.list.loading()"
                    aria-hidden="true"
                    >refresh</span
                >
                {{ texts.refresh }}
            </button>
            @if (canMark()) {
                <button
                    zxModalActions
                    type="button"
                    data-testid="mark-all"
                    [class]="markAllClasses"
                    [disabled]="!hasUnread() || mutations.markingAll()"
                    (click)="markAll()"
                >
                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true">done_all</span>
                    {{ texts.markAll }}
                </button>
            }

            <div
                role="group"
                [attr.aria-label]="texts.stateLabel"
                class="flex flex-wrap items-center gap-gutter-xs border-b border-outline-variant bg-surface-container-low px-gutter-lg py-gutter-sm"
            >
                @for (option of stateOptions; track option.value) {
                    <button
                        type="button"
                        [class]="chipClasses(option.value)"
                        [attr.aria-pressed]="params().state === option.value"
                        (click)="changeState(option.value)"
                    >
                        {{ option.label }}
                    </button>
                }
            </div>

            @if (!canMark()) {
                <div class="px-gutter-lg pt-gutter-md">
                    <zx-alert variant="info" icon="visibility" data-testid="read-only-note">{{
                        texts.readerNote
                    }}</zx-alert>
                </div>
            }
            <div class="grid empty:hidden" aria-live="polite">
                @if (showNew()) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0 px-gutter-lg pt-gutter-md">
                            <zx-alert variant="info" icon="notifications_active" data-testid="new-notices">
                                <span class="flex flex-wrap items-center gap-gutter-sm">
                                    {{ texts.newNotices(watcher.newSince()) }}
                                    <button
                                        type="button"
                                        [class]="linkClasses"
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
                @if (state.reloadFailed() !== null) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0 px-gutter-lg pt-gutter-md">
                            <zx-alert variant="warning" data-testid="reload-failed">
                                <span class="flex flex-wrap items-center gap-gutter-sm">
                                    {{ texts.reloadFailed }}
                                    <button
                                        type="button"
                                        [class]="linkClasses"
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

            <section aria-labelledby="notifications-heading" [attr.aria-busy]="state.list.loading()">
                <h3 #heading id="notifications-heading" tabindex="-1" class="sr-only focus:outline-none">
                    {{ texts.listRegion }}
                </h3>
                @if (state.list.state().status === "error") {
                    <div class="p-gutter-lg">
                        <zx-error-state [error]="state.list.state().error" (retry)="state.load(query())" />
                    </div>
                } @else if (state.list.state().data; as page) {
                    @if (page.data.length === 0) {
                        <div class="zx-content-in flex flex-col items-center gap-gutter-xs p-gutter-xl text-center">
                            <span
                                class="material-symbols-outlined text-[28px] text-on-surface-variant"
                                aria-hidden="true"
                                >notifications_off</span
                            >
                            <p class="m-0 text-body-md text-on-surface-variant" data-testid="empty">
                                {{ texts.empty }}
                            </p>
                        </div>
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
                            <zx-movements-pager
                                class="border-t border-outline-variant px-gutter-lg py-gutter-md"
                                [page]="page.page"
                                [totalPages]="page.totalPages"
                                [busy]="state.list.loading()"
                                (pageChange)="goToPage($event)"
                            />
                        }
                    }
                } @else {
                    <div class="p-gutter-lg">
                        <zx-skeleton kind="list" [rows]="4" />
                    </div>
                }
            </section>
        </zx-modal-frame>
    `,
})
export class NotificationsDialogComponent {
    private readonly auth = inject(AuthService);
    private readonly active = inject(ActiveGroup);
    private readonly unread = inject(UnreadCountService);
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private focusOnArrival = false;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly state = inject(NotificationsState);
    protected readonly watcher = inject(NoticeWatcher);
    protected readonly mutations = inject(NotificationMutations);
    protected readonly texts = NOTIFICATION_TEXTS;
    protected readonly refreshClasses = `${ACTION} border border-outline-variant bg-surface text-on-surface hover:bg-surface-container`;
    protected readonly markAllClasses = `${ACTION} bg-primary text-on-primary hover:opacity-95`;
    protected readonly linkClasses = LINK;
    protected readonly stateOptions = (Object.keys(NOTIFICATION_TEXTS.stateOptions) as StateParam[]).map((value) => ({
        value,
        label: NOTIFICATION_TEXTS.stateOptions[value],
    }));

    // La query pertenece a la vista de fondo: filtro y página viven aquí y la ruta auxiliar solo da el valor inicial.
    protected readonly params = signal(parseNotificationParams(this.session.params));
    protected readonly query = computed(() => ({
        leida: STATE_FILTER[this.params().state],
        page: this.params().page,
        limit: NOTIFICATIONS_PAGE_SIZE,
    }));
    protected readonly canMark = computed(() => canMarkNotifications(this.auth.role()));
    protected readonly unreadCount = computed(() => this.unread.count() ?? 0);
    protected readonly hasUnread = computed(() => this.unreadCount() > 0);
    protected readonly showNew = computed(() => this.watcher.newSince() > 0 && this.params().page === 1);
    protected readonly subtitle = computed(() => {
        const summary = this.texts.unreadSummary(this.unreadCount());
        return this.canMark() ? `${summary} · ${this.texts.markAllHelp}` : summary;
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
                    this.params.set({ ...params, page: target });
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

    protected chipClasses(value: StateParam): string {
        return this.params().state === value
            ? `${CHIP} bg-primary text-on-primary`
            : `${CHIP} border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface`;
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected groupName(groupId: string | null): string | null {
        return groupNameOf(groupId, this.active.groups());
    }

    protected changeState(state: StateParam): void {
        this.params.set({ state, page: 1 });
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        this.params.update((params) => ({ ...params, page }));
    }

    protected showAll(): void {
        this.watcher.acknowledge();
        this.state.refresh();
    }

    protected markAll(): void {
        void this.mutations.markAll();
    }
}
