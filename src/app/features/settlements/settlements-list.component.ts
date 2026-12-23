import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import type { ActionContext, SettlementsQuery } from "@app/core/settlements";
import { buttonClasses, EmptyStateComponent, ErrorStateComponent } from "@app/shared";
import { MovementsPagerComponent } from "../accounts/movements/movements-pager.component";
import { SettlementRowComponent } from "./settlement-row.component";
import { SettlementsFiltersComponent } from "./settlements-filters.component";
import {
    clampPage,
    parseListParams,
    serializeListParams,
    type ListParams,
    type ListView,
    type Participation,
} from "./settlements-params";
import { SettlementsSkeletonComponent } from "./settlements-skeleton.component";
import { SettlementsState } from "./settlements-state.service";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

const MAX_STAGGER = 8;
const PANEL_ID = "settlements-panel";
const TAB_PREFIX = "settlements-tab";

@Component({
    selector: "zx-settlements-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        SettlementRowComponent,
        SettlementsFiltersComponent,
        SettlementsSkeletonComponent,
    ],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:p-gutter-lg"
            [attr.aria-label]="texts.listTitle"
            [attr.aria-busy]="state.list.state().status === 'loading'"
        >
            <h2 id="list-heading" class="font-headline text-title-lg text-on-surface">{{ texts.listTitle }}</h2>
            <zx-settlements-filters
                [view]="params().view"
                [participation]="params().participation"
                [panelId]="panelId"
                (viewChange)="changeView($event)"
                (participationChange)="changeParticipation($event)"
            />
            <div
                class="flex min-w-0 flex-col gap-gutter-md"
                role="tabpanel"
                [id]="panelId"
                tabindex="-1"
                [attr.aria-labelledby]="tabPrefix + '-' + params().view"
            >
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
                            class="zx-content-in m-0 flex list-none flex-col gap-gutter-md p-0"
                            [attr.aria-label]="texts.listRegion"
                        >
                            @for (item of page.data; track item.id; let index = $index) {
                                <li class="zx-item-in min-w-0" [style.--zx-index]="stagger(index)">
                                    <zx-settlement-row [settlement]="item" [ctx]="ctx()" />
                                </li>
                            }
                        </ul>
                        @if (page.totalPages > 1) {
                            <div class="flex justify-end" data-testid="settlements-pager">
                                <zx-movements-pager
                                    [page]="page.page"
                                    [totalPages]="page.totalPages"
                                    (pageChange)="goToPage($event)"
                                />
                            </div>
                        }
                    }
                } @else {
                    <zx-settlements-skeleton kind="rows" />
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

    protected changeView(value: ListView): void {
        void this.navigate({ ...this.params(), view: value, page: 1 });
    }

    protected changeParticipation(value: Participation): void {
        void this.navigate({ ...this.params(), participation: value, page: 1 });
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
