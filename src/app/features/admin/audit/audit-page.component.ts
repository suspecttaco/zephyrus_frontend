import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked, viewChild } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    NOW,
    PaginationComponent,
    SkeletonComponent,
    TIME_ZONE,
    buttonClasses,
} from "@app/shared";
import type { AuditQuery } from "../admin-api.service";
import { injectDesktop } from "../admin-dialog";
import { ADMIN_TEXTS } from "../admin-texts";
import { AuditDetailService } from "./audit-detail-dialog.component";
import { AuditFiltersComponent } from "./audit-filters.component";
import {
    EMPTY_FILTERS,
    clampPage,
    hasActiveFilters,
    parseAuditParams,
    serializeAuditParams,
    type AuditFilters,
} from "./audit-params";
import { periodToRange, validateRange } from "./audit-period";
import { AuditRowComponent } from "./audit-row.component";
import { AuditState } from "./audit-state.service";
import type { AuditEntry } from "./audit-texts";

const MAX_STAGGER = 8;

export function auditQuery(filters: AuditFilters, now: Date, timeZone: string | undefined): AuditQuery {
    return {
        page: filters.page,
        order: filters.order === "antiguas" ? "asc" : "desc",
        ...(filters.actor === null ? {} : { actor: filters.actor }),
        ...(filters.entity === null ? {} : { entidad: filters.entity }),
        ...(filters.entityId === null ? {} : { entidadId: filters.entityId }),
        ...(filters.action === null ? {} : { accion: filters.action }),
        ...(filters.outcome === null ? {} : { resultado: filters.outcome }),
        ...periodToRange(filters.period, filters.from, filters.to, now, timeZone),
    };
}

@Component({
    selector: "zx-audit-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        AuditFiltersComponent,
        AuditRowComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PaginationComponent,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-md" },
    template: `
        <zx-audit-filters
            [filters]="filters()"
            [rangeError]="rangeError()"
            (filtersChange)="applyFilters($event)"
            (clear)="clearFilters()"
        />
        <section
            class="flex flex-col gap-gutter-md"
            aria-labelledby="audit-heading"
            [attr.aria-busy]="state.list.loading()"
        >
            <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div class="flex flex-wrap items-baseline gap-gutter-sm">
                    <h2
                        #heading
                        id="audit-heading"
                        tabindex="-1"
                        class="m-0 font-headline text-title-lg text-on-surface focus:outline-none"
                    >
                        {{ texts.heading }}
                    </h2>
                    @if (page(); as current) {
                        <span class="font-label text-label-lg text-on-surface-variant" data-testid="audit-total">{{
                            texts.total(current.total)
                        }}</span>
                    }
                </div>
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <button
                        type="button"
                        data-testid="order-toggle"
                        [class]="secondaryClasses"
                        [attr.aria-label]="texts.orderLabel + ': ' + orderLabel()"
                        (click)="toggleOrder()"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">{{
                            filters().order === "antiguas" ? "arrow_upward" : "arrow_downward"
                        }}</span>
                        {{ orderLabel() }}
                    </button>
                    <button
                        type="button"
                        data-testid="refresh"
                        [class]="secondaryClasses"
                        [attr.aria-busy]="state.list.loading() || state.list.reloading() ? 'true' : null"
                        (click)="state.reload()"
                    >
                        <span
                            class="material-symbols-outlined text-title-md"
                            [class.animate-spin]="state.list.loading() || state.list.reloading()"
                            [class.motion-reduce:animate-none]="state.list.loading() || state.list.reloading()"
                            aria-hidden="true"
                            >refresh</span
                        >
                        {{ admin.refresh }}
                    </button>
                </div>
            </div>

            @if (state.list.state().status === "error") {
                <zx-error-state [error]="state.list.state().error" (retry)="state.reload()">
                    @if (filtered()) {
                        <button type="button" [class]="secondaryClasses" (click)="clearFilters()">
                            {{ texts.clearFilters }}
                        </button>
                    }
                </zx-error-state>
            } @else if (page(); as current) {
                @if (state.list.reloadFailed()) {
                    <zx-alert variant="warning" icon="sync_problem" data-testid="reload-failed">
                        <span class="flex flex-wrap items-center gap-gutter-sm">
                            {{ texts.reloadFailed }}
                            <button type="button" [class]="secondaryClasses" (click)="state.reload()">
                                {{ admin.retry }}
                            </button>
                        </span>
                    </zx-alert>
                }
                @if (current.data.length === 0) {
                    @if (filtered()) {
                        <zx-empty-state
                            icon="filter_alt_off"
                            [title]="texts.emptyFilteredTitle"
                            [message]="texts.emptyFilteredMessage"
                        >
                            <button type="button" [class]="secondaryClasses" (click)="clearFilters()">
                                {{ texts.clearFilters }}
                            </button>
                        </zx-empty-state>
                    } @else {
                        <zx-empty-state icon="fact_check" [title]="texts.emptyTitle" [message]="texts.emptyMessage" />
                    }
                } @else {
                    @if (desktop()) {
                        <div class="zx-content-in overflow-x-auto rounded border border-outline-variant bg-surface">
                            <table class="w-full border-collapse text-left" data-testid="audit-table">
                                <caption class="sr-only">
                                    {{
                                        texts.listRegion
                                    }}
                                </caption>
                                <thead class="bg-surface-container-low">
                                    <tr class="font-label text-label-md text-on-surface-variant">
                                        <th scope="col" class="px-gutter-md py-gutter-sm font-normal">
                                            {{ columns.when }}
                                        </th>
                                        <th scope="col" class="px-gutter-md py-gutter-sm font-normal">
                                            {{ columns.action }}
                                        </th>
                                        <th scope="col" class="px-gutter-md py-gutter-sm font-normal">
                                            {{ columns.who }}
                                        </th>
                                        <th scope="col" class="px-gutter-md py-gutter-sm font-normal">
                                            {{ columns.entity }}
                                        </th>
                                        <th scope="col" class="px-gutter-md py-gutter-sm font-normal">
                                            {{ columns.outcome }}
                                        </th>
                                        <th scope="col" class="px-gutter-md py-gutter-sm font-normal">
                                            {{ columns.ip }}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    @for (item of current.data; track item.id; let index = $index) {
                                        <tr
                                            zxAuditRow
                                            class="zx-item-in"
                                            layout="table"
                                            [entry]="item"
                                            [style.--zx-index]="stagger(index)"
                                            (open)="openDetail($event)"
                                        ></tr>
                                    }
                                </tbody>
                            </table>
                        </div>
                    } @else {
                        <ul
                            class="zx-content-in m-0 flex list-none flex-col gap-gutter-sm p-0"
                            [attr.aria-label]="texts.listRegion"
                            data-testid="audit-cards"
                        >
                            @for (item of current.data; track item.id; let index = $index) {
                                <li
                                    zxAuditRow
                                    class="zx-item-in"
                                    layout="card"
                                    [entry]="item"
                                    [style.--zx-index]="stagger(index)"
                                    (open)="openDetail($event)"
                                ></li>
                            }
                        </ul>
                    }
                    @if (current.totalPages > 1) {
                        <zx-pagination
                            [page]="current.page"
                            [totalPages]="current.totalPages"
                            [busy]="state.list.loading()"
                            [label]="texts.paginationLabel"
                            (pageChange)="goToPage($event)"
                        />
                    }
                }
            } @else if (rangeError() === null) {
                <zx-skeleton kind="table" [rows]="5" [label]="texts.skeleton" />
            }
        </section>
    `,
})
export class AuditPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly detail = inject(AuditDetailService);
    private readonly directory = inject(MemberDirectory);
    private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private focusOnArrival = false;

    protected readonly state = inject(AuditState);
    protected readonly desktop = injectDesktop();
    protected readonly admin = ADMIN_TEXTS;
    protected readonly texts = ADMIN_TEXTS.audit;
    protected readonly columns = ADMIN_TEXTS.audit.columns;
    protected readonly secondaryClasses = buttonClasses("secondary");

    protected readonly filters = computed(() => parseAuditParams(this.queryParams()));
    protected readonly page = computed(() => this.state.list.state().data);
    protected readonly filtered = computed(() => hasActiveFilters(this.filters()));
    protected readonly rangeError = computed(() => {
        const { period, from, to } = this.filters();
        return validateRange(period, from, to);
    });
    protected readonly orderLabel = computed(() => ADMIN_TEXTS.audit.orderOptions[this.filters().order]);

    constructor() {
        void this.directory.loadUsers();
        effect(() => {
            const filters = this.filters();
            if (this.rangeError() !== null) {
                return;
            }
            untracked(() => {
                this.state.load(auditQuery(filters, this.now(), this.timeZone));
            });
        });
        effect(() => {
            const current = this.state.list.state();
            const filters = this.filters();
            if (current.status !== "ready" || current.data === null) {
                return;
            }
            const target = clampPage(filters.page, current.data.totalPages);
            untracked(() => {
                if (target !== filters.page) {
                    void this.navigate({ ...filters, page: target }, true);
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

    protected applyFilters(patch: Partial<AuditFilters>): void {
        void this.navigate({ ...this.filters(), ...patch, page: 1 });
    }

    protected clearFilters(): void {
        void this.navigate({ ...EMPTY_FILTERS, order: this.filters().order });
    }

    protected toggleOrder(): void {
        const order = this.filters().order === "antiguas" ? "recientes" : "antiguas";
        void this.navigate({ ...this.filters(), order, page: 1 });
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.navigate({ ...this.filters(), page });
    }

    protected async openDetail(entry: AuditEntry): Promise<void> {
        const result = await this.detail.open({ entry });
        if (result !== undefined) {
            this.applyFilters({ entityId: result.entityId });
        }
    }

    private navigate(filters: AuditFilters, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeAuditParams(filters),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
