import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import type { ActionContext, SettlementsQuery } from "@app/core/settlements";
import {
    buttonClasses,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    PaginationComponent,
    SkeletonComponent,
    TabsComponent,
    type ChipOption,
    type TabOption,
} from "@app/shared";
import { SettlementRowComponent } from "./settlement-row.component";
import {
    clampPage,
    parseListParams,
    serializeListParams,
    type ListParams,
    type ListView,
    type Participation,
} from "./settlements-params";
import { SettlementsState } from "./settlements-state.service";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

const MAX_STAGGER = 8;
const PANEL_ID = "settlements-panel";
const TAB_PREFIX = "settlements-tab";

@Component({
    selector: "zx-settlements-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PaginationComponent,
        SettlementRowComponent,
        SkeletonComponent,
        TabsComponent,
    ],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
            aria-labelledby="list-heading"
            [attr.aria-busy]="state.list.state().status === 'loading'"
        >
            <h2 id="list-heading" class="font-headline text-title-lg text-on-surface">{{ texts.listTitle }}</h2>
            <zx-tabs
                [idPrefix]="tabPrefix"
                [label]="texts.tabsLabel"
                [options]="tabOptions"
                [value]="params().view"
                (valueChange)="changeView($event)"
            />
            <zx-chip-group
                [label]="texts.filterLabel"
                [options]="chipOptions"
                [value]="params().participation"
                (valueChange)="changeParticipation($event)"
            />
            <div role="tabpanel" [id]="panelId" tabindex="-1" [attr.aria-labelledby]="tabPrefix + '-' + params().view">
                @if (state.list.state().status === "error") {
                    <zx-error-state
                        [compact]="true"
                        [error]="state.list.state().error"
                        (retry)="state.reload('list')"
                    />
                } @else if (state.list.state().data; as page) {
                    @if (page.data.length === 0) {
                        @if (params().participation !== "todas") {
                            <zx-empty-state
                                icon="filter_alt_off"
                                [title]="texts.emptyFiltered"
                                [message]="texts.emptyFilteredMessage"
                            >
                                <button type="button" [class]="secondaryClasses" (click)="clearFilter()">
                                    {{ texts.clearFilter }}
                                </button>
                            </zx-empty-state>
                        } @else if (params().view === "pendientes") {
                            <zx-empty-state
                                icon="handshake"
                                [title]="texts.emptyPending"
                                [message]="texts.emptyPendingMessage"
                            />
                        } @else {
                            <zx-empty-state
                                icon="history"
                                [title]="texts.emptyClosed"
                                [message]="texts.emptyClosedMessage"
                            />
                        }
                    } @else {
                        <ul
                            class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                            [attr.aria-label]="texts.listRegion"
                        >
                            @for (item of page.data; track item.id; let index = $index) {
                                <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                    <zx-settlement-row [settlement]="item" [ctx]="ctx()" />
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
            </div>
        </section>
    `,
})
export class SettlementsListComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly auth = inject(AuthService);
    private readonly active = inject(ActiveGroup);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly state = inject(SettlementsState);
    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly panelId = PANEL_ID;
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly tabOptions: readonly TabOption[] = [
        { value: "pendientes", label: SETTLEMENT_TEXTS.tabPending, controls: PANEL_ID },
        { value: "cerradas", label: SETTLEMENT_TEXTS.tabClosed, controls: PANEL_ID },
    ];
    protected readonly chipOptions: readonly ChipOption[] = [
        { value: "todas", label: SETTLEMENT_TEXTS.filterAll },
        { value: "pago", label: SETTLEMENT_TEXTS.filterPaying },
        { value: "cobro", label: SETTLEMENT_TEXTS.filterCollecting },
    ];

    readonly ctx = input.required<ActionContext>();

    protected readonly params = computed(() => parseListParams(this.query()));

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            const params = this.params();
            const me = this.auth.user()?.id ?? null;
            if (id === null) {
                return;
            }
            untracked(() => {
                this.state.loadList(this.toQuery(params, me));
            });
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

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected changeView(value: string): void {
        void this.navigate({ ...this.params(), view: value as ListView, page: 1 });
    }

    protected changeParticipation(value: string): void {
        void this.navigate({ ...this.params(), participation: value as Participation, page: 1 });
    }

    protected clearFilter(): void {
        void this.navigate({ ...this.params(), participation: "todas", page: 1 });
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    private toQuery(params: ListParams, me: string | null): SettlementsQuery {
        return {
            page: params.page,
            pending: params.view === "pendientes",
            fromUserId: params.participation === "pago" ? me : null,
            toUserId: params.participation === "cobro" ? me : null,
        };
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
