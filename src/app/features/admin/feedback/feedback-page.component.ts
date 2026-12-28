import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked, viewChild } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { type Feedback, type FeedbackStatus } from "@app/core/feedback";
import {
    AlertComponent,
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
import { FeedbackCardComponent } from "./feedback-card.component";
import { FeedbackCount } from "./feedback-count.service";
import { FeedbackMutations } from "./feedback-mutations.service";
import {
    EMPTY_FEEDBACK_PARAMS,
    parseFeedbackParams,
    serializeFeedbackParams,
    type FeedbackParams,
} from "./feedback-params";
import { FeedbackState } from "./feedback-state.service";

const MAX_STAGGER = 8;

function chips(options: Record<string, string>): readonly ChipOption[] {
    // «Todos» tiene la clave vacía y un objeto no garantiza que quede primero.
    return Object.entries(options)
        .sort(([a], [b]) => Number(a !== "") - Number(b !== ""))
        .map(([value, label]) => ({ value, label }));
}

@Component({
    selector: "zx-feedback-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        FeedbackCardComponent,
        MovementsPagerComponent,
        SkeletonComponent,
    ],
    providers: [FeedbackState, FeedbackMutations],
    host: { class: "flex flex-col gap-gutter-md" },
    template: `
        <section
            class="flex flex-col gap-gutter-md"
            aria-labelledby="feedback-heading"
            [attr.aria-busy]="state.list.loading()"
        >
            <div class="flex flex-col justify-between gap-gutter-sm sm:flex-row sm:items-center">
                <div class="flex flex-wrap items-baseline gap-gutter-sm">
                    <h2
                        #heading
                        id="feedback-heading"
                        tabindex="-1"
                        class="m-0 font-label text-title-md text-on-surface focus:outline-none"
                    >
                        {{ texts.heading }}
                    </h2>
                    @if (page(); as current) {
                        <span
                            class="font-label text-label-md tabular-nums text-on-surface-variant"
                            data-testid="feedback-total"
                            >{{ texts.total(current.total) }}</span
                        >
                    }
                </div>
                <button
                    type="button"
                    data-testid="refresh"
                    class="self-start sm:self-auto"
                    [class]="pill"
                    [attr.aria-busy]="busy() ? 'true' : null"
                    (click)="reload()"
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

            <div class="flex flex-col gap-gutter-sm">
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <span class="font-label text-label-md text-on-surface-variant" aria-hidden="true">{{
                        texts.statusFilter
                    }}</span>
                    <zx-chip-group
                        data-testid="status-filter"
                        [soft]="true"
                        [label]="texts.statusFilter"
                        [options]="statusOptions"
                        [value]="params().status ?? ''"
                        (valueChange)="changeStatusFilter($event)"
                    />
                </div>
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <span class="font-label text-label-md text-on-surface-variant" aria-hidden="true">{{
                        texts.typeFilter
                    }}</span>
                    <zx-chip-group
                        data-testid="type-filter"
                        [soft]="true"
                        [label]="texts.typeFilter"
                        [options]="typeOptions"
                        [value]="params().type ?? ''"
                        (valueChange)="changeTypeFilter($event)"
                    />
                </div>
                <button
                    type="button"
                    data-testid="order-toggle"
                    class="self-start"
                    [class]="pill"
                    [attr.aria-label]="texts.orderLabel + ': ' + orderName()"
                    (click)="toggleOrder()"
                >
                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true">{{
                        params().order === "antiguos" ? "arrow_upward" : "arrow_downward"
                    }}</span>
                    <span>{{ orderName() }}</span>
                </button>
            </div>

            @if (state.list.state().status === "error") {
                <zx-error-state [error]="state.list.state().error" (retry)="reload()" />
            } @else if (page(); as current) {
                @if (state.list.reloadFailed()) {
                    <zx-alert variant="warning" icon="sync_problem" data-testid="reload-failed">
                        <span class="flex flex-wrap items-center gap-gutter-sm">
                            {{ texts.reloadFailed }}
                            <button type="button" [class]="pill" (click)="reload()">{{ admin.retry }}</button>
                        </span>
                    </zx-alert>
                }
                @if (current.data.length > 0) {
                    <ul
                        class="m-0 flex list-none flex-col gap-gutter-sm p-0"
                        [attr.aria-label]="texts.listRegion"
                        data-testid="feedback-list"
                    >
                        @for (item of current.data; track item.id; let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(index)" (animate.leave)="leave($event)">
                                <zx-feedback-card
                                    [item]="item"
                                    [busy]="mutations.busy(item.id)"
                                    (statusChange)="setStatus(item, $event)"
                                />
                            </li>
                        }
                    </ul>
                } @else if (busy()) {
                    <zx-skeleton kind="list" [rows]="3" [label]="texts.skeleton" />
                } @else if (filtered()) {
                    <zx-empty-state icon="filter_alt_off" [title]="texts.emptyFiltered" message="">
                        <button type="button" data-testid="clear-filters" [class]="pill" (click)="clearFilters()">
                            {{ texts.clearFilters }}
                        </button>
                    </zx-empty-state>
                } @else {
                    <zx-empty-state icon="rate_review" [title]="texts.emptyTitle" [message]="texts.emptyMessage" />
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
export class FeedbackPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly count = inject(FeedbackCount);
    private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private focusOnArrival = false;

    protected readonly state = inject(FeedbackState);
    protected readonly mutations = inject(FeedbackMutations);
    protected readonly admin = ADMIN_TEXTS;
    protected readonly texts = ADMIN_TEXTS.feedback;
    protected readonly pill = PILL_BUTTON;
    protected readonly leave = leaveItem;
    protected readonly statusOptions = chips(ADMIN_TEXTS.feedback.statusOptions);
    protected readonly typeOptions = chips(ADMIN_TEXTS.feedback.typeOptions);

    protected readonly params = computed(() => parseFeedbackParams(this.queryParams()));
    protected readonly page = computed(() => this.state.list.state().data);
    protected readonly busy = computed(() => this.state.list.loading() || this.state.list.reloading());
    protected readonly filtered = computed(() => this.params().status !== null || this.params().type !== null);
    protected readonly orderName = computed(() => this.texts.orderOptions[this.params().order]);

    constructor() {
        effect(() => {
            const { status, type, order, page } = this.params();
            untracked(() => {
                this.state.load({
                    page,
                    order: order === "antiguos" ? "asc" : "desc",
                    ...(status === null ? {} : { estado: status }),
                    ...(type === null ? {} : { tipo: type }),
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

    protected reload(): void {
        this.state.reload();
        this.count.refresh();
    }

    protected changeStatusFilter(value: string): void {
        this.filter({ status: value === "" ? null : (value as FeedbackStatus) });
    }

    protected changeTypeFilter(value: string): void {
        this.filter({ type: value === "" ? null : (value as Feedback["type"]) });
    }

    protected toggleOrder(): void {
        this.filter({ order: this.params().order === "antiguos" ? "recientes" : "antiguos" });
    }

    protected clearFilters(): void {
        void this.navigate({ ...EMPTY_FEEDBACK_PARAMS, order: this.params().order });
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.navigate({ ...this.params(), page });
    }

    protected async setStatus(item: Feedback, status: FeedbackStatus): Promise<void> {
        await this.mutations.setStatus(item, status);
        // La fila que sale del filtro se lleva el foco consigo.
        if (!this.page()?.data.some((row) => row.id === item.id) && document.activeElement === document.body) {
            this.heading()?.nativeElement.focus({ preventScroll: true });
        }
    }

    private filter(change: Partial<FeedbackParams>): void {
        void this.navigate({ ...this.params(), ...change, page: 1 });
    }

    private navigate(params: FeedbackParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeFeedbackParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
