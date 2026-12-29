import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { ActiveGroup } from "@app/core/groups";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    modalLink,
    MovementsPagerComponent,
} from "@app/shared";
import { DebtRowComponent } from "./debt-row.component";
import type { DebtsContext } from "./debts-context";
import { DebtsFiltersComponent } from "./debts-filters.component";
import {
    clampPage,
    parseListParams,
    PARTICIPATION_ROLE,
    serializeListParams,
    STATE_STATUS,
    type ListParams,
    type ParticipationParam,
    type StateParam,
} from "./debts-params";
import { DebtsSkeletonComponent } from "./debts-skeleton.component";
import { DebtsState } from "./debts-state.service";
import { DEBT_TEXTS } from "./debts-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-debts-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DebtRowComponent,
        DebtsFiltersComponent,
        DebtsSkeletonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        CreateLinkComponent,
    ],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            [attr.aria-label]="texts.listTitle"
            [attr.aria-busy]="state.list.state().status === 'loading'"
        >
            <h2 class="font-headline text-title-lg text-on-surface">{{ texts.listTitle }}</h2>
            <zx-debts-filters
                [state]="params().state"
                [participation]="params().participation"
                (stateChange)="changeState($event)"
                (participationChange)="changeParticipation($event)"
            />
            @if (state.list.state().status === "error") {
                <zx-error-state [compact]="true" [error]="state.list.state().error" (retry)="state.reload('list')" />
            } @else if (state.list.state().data; as page) {
                @if (page.data.length === 0) {
                    @if (filtered()) {
                        <zx-empty-state
                            icon="filter_alt_off"
                            [title]="texts.emptyFiltered"
                            [message]="texts.emptyFilteredMessage"
                        >
                            <button type="button" [class]="secondaryClasses" (click)="clearFilters()">
                                {{ texts.clearFilters }}
                            </button>
                        </zx-empty-state>
                    } @else {
                        <zx-empty-state
                            icon="request_quote"
                            [title]="texts.emptyList"
                            [message]="texts.emptyListMessage"
                        >
                            @if (ctx().canWrite) {
                                <zx-create-link
                                    [link]="debtLink"
                                    [linkClass]="primaryClasses"
                                    [blockedBy]="debtsLimit.blockedBy()"
                                    >{{ texts.registerDebt }}</zx-create-link
                                >
                            }
                        </zx-empty-state>
                    }
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col gap-gutter-sm p-0"
                        [attr.aria-label]="texts.listRegion"
                    >
                        @for (item of page.data; track item.id; let index = $index) {
                            <li class="zx-item-in min-w-0" [style.--zx-index]="stagger(index)">
                                <zx-debt-row [debt]="item" />
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <div class="flex justify-end" data-testid="debts-pager">
                            <zx-movements-pager
                                [page]="page.page"
                                [totalPages]="page.totalPages"
                                (pageChange)="goToPage($event)"
                            />
                        </div>
                    }
                }
            } @else {
                <zx-debts-skeleton kind="rows" />
            }
        </section>
    `,
})
export class DebtsListComponent {
    protected readonly debtLink = modalLink("deuda-hogar", "nueva");
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly active = inject(ActiveGroup);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly state = inject(DebtsState);
    protected readonly texts = DEBT_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly primaryClasses = buttonClasses("primary");

    readonly ctx = input.required<DebtsContext>();

    protected readonly params = computed(() => parseListParams(this.query()));
    protected readonly filtered = computed(
        () => this.params().state !== "todas" || this.params().participation !== "todas",
    );

    protected readonly debtsLimit = limitUsage({
        noticeId: "limit-notice-household-debts",
        resources: ["household_debts"],
        groupId: () => this.active.activeId(),
        enabled: () => this.ctx().canWrite,
    });

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            const params = this.params();
            if (id === null) {
                return;
            }
            untracked(() => {
                this.state.loadList({
                    page: params.page,
                    status: STATE_STATUS[params.state],
                    role: PARTICIPATION_ROLE[params.participation],
                });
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

    protected changeState(value: string): void {
        void this.navigate({ ...this.params(), state: value as StateParam, page: 1 });
    }

    protected changeParticipation(value: string): void {
        void this.navigate({ ...this.params(), participation: value as ParticipationParam, page: 1 });
    }

    protected clearFilters(): void {
        void this.navigate({ ...this.params(), state: "todas", participation: "todas", page: 1 });
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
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
