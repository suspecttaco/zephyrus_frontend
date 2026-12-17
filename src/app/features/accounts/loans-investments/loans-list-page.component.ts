import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    buttonClasses,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    PaginationComponent,
    SkeletonComponent,
    type ChipOption,
} from "@app/shared";
import { contextFor } from "./group-context";
import { LiFrameComponent } from "./li-frame.component";
import { LoanRowComponent } from "./loan-row.component";
import { LoansListState } from "./loans-list-state.service";
import { LI_TEXTS } from "./loans-investments-texts";
import {
    clampPage,
    needsNormalizing,
    parseLoanListParams,
    serializeLoanListParams,
    STATE_STATUS,
    type LoanListParams,
    type LoanParticipationParam,
    type LoanStateParam,
} from "./loans-investments-params";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-loans-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        LiFrameComponent,
        LoanRowComponent,
        PaginationComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-li-frame tab="loans" [busy]="state.busy()" (refresh)="state.reload()">
            <ng-template>
                <div class="flex flex-col gap-gutter-md">
                    <section
                        class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
                        aria-labelledby="loans-list-heading"
                        [attr.aria-busy]="state.list.state().status === 'loading'"
                    >
                        <div class="flex flex-wrap items-baseline justify-between gap-gutter-sm">
                            <h2 id="loans-list-heading" class="font-headline text-title-lg text-on-surface">
                                {{ texts.listTitle }}
                            </h2>
                            @if (state.list.state().data; as page) {
                                <span class="font-label text-label-lg text-on-surface-variant" data-testid="total">{{
                                    texts.total(page.total)
                                }}</span>
                            }
                        </div>
                        <zx-chip-group
                            [label]="texts.stateLabel"
                            [options]="stateOptions"
                            [value]="params().state"
                            (valueChange)="changeState($event)"
                        />
                        <zx-chip-group
                            [label]="texts.participationLabel"
                            [options]="participationOptions"
                            [value]="params().participation"
                            (valueChange)="changeParticipation($event)"
                        />
                        @if (state.list.state().status === "error") {
                            <zx-error-state
                                [compact]="true"
                                [error]="state.list.state().error"
                                (retry)="state.reload()"
                            />
                        } @else if (state.list.state().data; as page) {
                            @if (page.data.length === 0) {
                                @if (filtered()) {
                                    <zx-empty-state
                                        icon="filter_alt_off"
                                        [title]="texts.emptyFiltered(params().state)"
                                        [message]="texts.emptyFilteredMessage"
                                    >
                                        <button type="button" [class]="secondaryClasses" (click)="clearFilters()">
                                            {{ texts.clearFilters }}
                                        </button>
                                    </zx-empty-state>
                                } @else {
                                    <zx-empty-state
                                        icon="handshake"
                                        [title]="texts.emptyList"
                                        [message]="texts.emptyListMessage"
                                    >
                                        @if (ctx().canWrite) {
                                            <a [class]="primaryClasses" routerLink="/prestamos/nuevo">{{
                                                registerLabel
                                            }}</a>
                                        }
                                    </zx-empty-state>
                                }
                            } @else {
                                <ul
                                    class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                                    [attr.aria-label]="texts.listRegion"
                                >
                                    @for (item of page.data; track item.id; let index = $index) {
                                        <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                            <zx-loan-row [loan]="item" />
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
                    <p
                        class="m-0 flex flex-wrap items-center gap-x-gutter-sm text-body-md text-on-surface-variant"
                        data-testid="balances-note"
                    >
                        {{ texts.balancesNote }}
                        <a
                            class="inline-flex min-h-11 items-center font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            routerLink="/balances"
                            >{{ texts.viewBalances }}</a
                        >
                    </p>
                </div>
            </ng-template>
        </zx-li-frame>
    `,
})
export class LoansListPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly state = inject(LoansListState);
    protected readonly texts = LI_TEXTS.loans;
    protected readonly registerLabel = LI_TEXTS.frame.registerLoan;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly stateOptions: readonly ChipOption[] = (
        Object.keys(LI_TEXTS.loans.stateOptions) as LoanStateParam[]
    ).map((value) => ({ value, label: LI_TEXTS.loans.stateOptions[value] }));
    protected readonly participationOptions: readonly ChipOption[] = (
        Object.keys(LI_TEXTS.loans.participationOptions) as LoanParticipationParam[]
    ).map((value) => ({ value, label: LI_TEXTS.loans.participationOptions[value] }));

    protected readonly params = computed(() => parseLoanListParams(this.query()));
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly filtered = computed(
        () => this.params().state !== "activos" || this.params().participation !== "todos",
    );

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            const params = this.params();
            const me = this.auth.user()?.id ?? null;
            if (id === null || this.active.status() !== "ready" || this.query().has("hogar")) {
                return;
            }
            untracked(() => {
                this.state.load({
                    page: params.page,
                    status: STATE_STATUS[params.state],
                    lenderId: params.participation === "preste" ? me : null,
                    borrowerId: params.participation === "me-prestaron" ? me : null,
                });
            });
        });
        effect(() => {
            const raw = this.query();
            const params = this.params();
            const serialized = serializeLoanListParams(params);
            if (needsNormalizing(raw, serialized)) {
                untracked(() => {
                    void this.navigate(params, true);
                });
            }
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
        void this.navigate({ ...this.params(), state: value as LoanStateParam, page: 1 });
    }

    protected changeParticipation(value: string): void {
        void this.navigate({ ...this.params(), participation: value as LoanParticipationParam, page: 1 });
    }

    protected clearFilters(): void {
        void this.navigate({ ...this.params(), state: "activos", participation: "todos", page: 1 });
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    private navigate(params: LoanListParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeLoanListParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
