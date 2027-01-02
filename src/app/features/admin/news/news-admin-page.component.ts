import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked, viewChild } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import type { ManagedReleaseNote, ReleaseNoteStatus } from "@app/core/release-notes/release-note-model";
import {
    AlertComponent,
    ButtonComponent,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    MovementsPagerComponent,
    SkeletonComponent,
    leaveItem,
    type ChipOption,
} from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";
import { PILL_BUTTON } from "../admin-ui";
import { clampPage } from "../users/users-params";
import { NewsAdminCardComponent } from "./news-admin-card.component";
import { NewsAdminMutations } from "./news-admin-mutations.service";
import {
    EMPTY_NEWS_ADMIN_PARAMS,
    parseNewsAdminParams,
    serializeNewsAdminParams,
    type NewsAdminParams,
} from "./news-admin-params";
import { NewsAdminState } from "./news-admin-state.service";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-news-admin-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        NewsAdminCardComponent,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-md" },
    template: `
        <section
            class="flex flex-col gap-gutter-md"
            aria-labelledby="news-admin-heading"
            [attr.aria-busy]="state.list.loading()"
        >
            <div class="flex flex-col justify-between gap-gutter-sm sm:flex-row sm:items-center">
                <div class="flex flex-wrap items-baseline gap-gutter-sm">
                    <h2
                        #heading
                        id="news-admin-heading"
                        tabindex="-1"
                        class="m-0 font-label text-title-md text-on-surface focus:outline-none"
                    >
                        {{ texts.heading }}
                    </h2>
                    @if (page(); as current) {
                        <span
                            class="font-label text-label-md tabular-nums text-on-surface-variant"
                            data-testid="news-total"
                            >{{ texts.total(current.total) }}</span
                        >
                    }
                </div>
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <button zxButton type="button" data-testid="create" (click)="openEditor(null)">
                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                        <span>{{ texts.create }}</span>
                    </button>
                    <button
                        type="button"
                        data-testid="refresh"
                        [class]="pill"
                        [attr.aria-busy]="busy() ? 'true' : null"
                        (click)="state.reload()"
                    >
                        <span
                            class="material-symbols-outlined text-[16px]"
                            [class.animate-spin]="busy()"
                            [class.motion-reduce:animate-none]="busy()"
                            aria-hidden="true"
                            >refresh</span
                        >
                        <span>{{ admin.refresh }}</span>
                    </button>
                </div>
            </div>

            <div class="flex flex-wrap items-center gap-gutter-sm">
                <zx-chip-group
                    data-testid="status-filter"
                    [soft]="true"
                    [label]="texts.statusFilter"
                    [options]="statusOptions"
                    [value]="params().status ?? ''"
                    (valueChange)="changeStatusFilter($event)"
                />
                <button
                    type="button"
                    data-testid="order-toggle"
                    [class]="pill"
                    [attr.aria-label]="texts.orderLabel + ': ' + orderName()"
                    (click)="toggleOrder()"
                >
                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true">{{
                        params().order === "antiguas" ? "arrow_upward" : "arrow_downward"
                    }}</span>
                    <span>{{ orderName() }}</span>
                </button>
            </div>

            @if (state.list.state().status === "error") {
                <zx-error-state [error]="state.list.state().error" (retry)="state.reload()" />
            } @else if (page(); as current) {
                @if (state.list.reloadFailed()) {
                    <zx-alert variant="warning" icon="sync_problem" data-testid="reload-failed">
                        <span class="flex flex-wrap items-center gap-gutter-sm">
                            {{ texts.reloadFailed }}
                            <button type="button" [class]="pill" (click)="state.reload()">{{ admin.retry }}</button>
                        </span>
                    </zx-alert>
                }
                @if (current.data.length > 0) {
                    <ul
                        class="m-0 flex list-none flex-col gap-gutter-sm p-0"
                        [attr.aria-label]="texts.listRegion"
                        data-testid="news-list"
                    >
                        @for (item of current.data; track item.id; let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(index)" (animate.leave)="leave($event)">
                                <zx-news-admin-card
                                    [item]="item"
                                    [busy]="mutations.busy(item.id)"
                                    (edit)="openEditor(item)"
                                    (publish)="change(item, 'publish')"
                                    (withdraw)="change(item, 'withdraw')"
                                    (remove)="change(item, 'remove')"
                                />
                            </li>
                        }
                    </ul>
                } @else if (busy()) {
                    <zx-skeleton kind="list" [rows]="3" [label]="texts.skeleton" />
                } @else if (params().status !== null) {
                    <zx-empty-state icon="filter_alt_off" [title]="texts.emptyFiltered" message="">
                        <button type="button" data-testid="clear-filters" [class]="pill" (click)="clearFilter()">
                            {{ texts.clearFilter }}
                        </button>
                    </zx-empty-state>
                } @else {
                    <zx-empty-state icon="campaign" [title]="texts.emptyTitle" [message]="texts.emptyMessage" />
                }
                @if (current.totalPages > 1) {
                    <zx-movements-pager
                        [page]="current.page"
                        [totalPages]="current.totalPages"
                        [busy]="state.list.loading()"
                        [label]="texts.paginationLabel"
                        (pageChange)="goToPage($event)"
                    />
                }
            } @else {
                <zx-skeleton kind="list" [rows]="4" [label]="texts.skeleton" />
            }
        </section>
    `,
})
export class NewsAdminPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private focusOnArrival = false;

    protected readonly state = inject(NewsAdminState);
    protected readonly mutations = inject(NewsAdminMutations);
    protected readonly admin = ADMIN_TEXTS;
    protected readonly texts = ADMIN_TEXTS.news;
    protected readonly pill = PILL_BUTTON;
    protected readonly leave = leaveItem;
    protected readonly statusOptions: readonly ChipOption[] = (["", "DRAFT", "PUBLISHED"] as const).map((value) => ({
        value,
        label: ADMIN_TEXTS.news.statusOptions[value],
    }));

    protected readonly params = computed(() => parseNewsAdminParams(this.queryParams()));
    protected readonly page = computed(() => this.state.list.state().data);
    protected readonly busy = computed(() => this.state.list.loading() || this.state.list.reloading());
    protected readonly orderName = computed(() => this.texts.orderOptions[this.params().order]);

    constructor() {
        effect(() => {
            const { status, order, page } = this.params();
            untracked(() => {
                this.state.load({
                    page,
                    order: order === "antiguas" ? "asc" : "desc",
                    ...(status === null ? {} : { estado: status }),
                });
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
                } else if (this.focusOnArrival) {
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

    protected openEditor(note: ManagedReleaseNote | null): void {
        this.state.select(note);
        void this.router.navigate(
            [{ outlets: { modal: note === null ? ["novedad"] : ["novedad", { id: note.id }] } }],
            {
                queryParamsHandling: "preserve",
            },
        );
    }

    protected async change(note: ManagedReleaseNote, action: "publish" | "withdraw" | "remove"): Promise<void> {
        await this.mutations[action](note);
    }

    protected changeStatusFilter(value: string): void {
        this.filter({ status: value === "" ? null : (value as ReleaseNoteStatus) });
    }

    protected toggleOrder(): void {
        this.filter({ order: this.params().order === "antiguas" ? "recientes" : "antiguas" });
    }

    protected clearFilter(): void {
        void this.navigate({ ...EMPTY_NEWS_ADMIN_PARAMS, order: this.params().order });
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.navigate({ ...this.params(), page });
    }

    private filter(change: Partial<NewsAdminParams>): void {
        void this.navigate({ ...this.params(), ...change, page: 1 });
    }

    private navigate(params: NewsAdminParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeNewsAdminParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
