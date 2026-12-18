import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    type AnimationCallbackEvent,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    AlertComponent,
    buttonClasses,
    leavePane,
    CardDirective,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    PaginationComponent,
    SelectFieldComponent,
    SkeletonComponent,
    type ChipOption,
    type SelectOption,
} from "@app/shared";
import { DebtRowComponent } from "./debt-row.component";
import { DebtsListState } from "./debts-list-state.service";
import { canWritePeople } from "./people-model";
import { PeopleOverview } from "./people-overview.service";
import {
    clampPage,
    parseDebtListParams,
    serializeDebtListParams,
    type DebtListParams,
    type DebtStateParam,
} from "./people-params";
import { PEOPLE_TEXTS } from "./people-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-debts-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        CardDirective,
        ChipGroupComponent,
        DebtRowComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PaginationComponent,
        RouterLink,
        SelectFieldComponent,
        SkeletonComponent,
    ],
    host: { class: "block" },
    template: `
        <section
            zxCard
            class="flex flex-col gap-gutter-md"
            aria-labelledby="debts-list-heading"
            [attr.aria-busy]="state.list.state().status === 'loading'"
        >
            <h2 id="debts-list-heading" class="font-headline text-title-lg text-on-surface">{{ texts.listTitle }}</h2>
            <zx-chip-group
                [label]="texts.stateLabel"
                [options]="stateOptions"
                [value]="params().state"
                (valueChange)="changeState($event)"
            />
            <zx-select-field
                [label]="texts.personLabel"
                [options]="personOptions()"
                [value]="params().personId ?? ''"
                (valueChange)="changePerson($event)"
            />
            <div class="grid empty:hidden">
                @if (params().accountId !== null) {
                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <div
                                role="group"
                                class="flex w-fit max-w-full items-center gap-gutter-xs rounded-full border border-outline-variant bg-surface-container-low py-gutter-xs pl-gutter-md pr-gutter-xs"
                                [attr.aria-label]="texts.accountFilterRegion"
                                data-testid="account-filter"
                            >
                                <span class="min-w-0 break-words font-label text-label-lg text-on-surface">{{
                                    accountChip()
                                }}</span>
                                <button
                                    type="button"
                                    class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-on-surface-variant transition-colors duration-state-change hover:bg-surface-container hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    data-testid="remove-account-filter"
                                    (click)="removeAccountFilter()"
                                >
                                    <span class="material-symbols-outlined text-title-md" aria-hidden="true"
                                        >close</span
                                    >
                                    <span class="sr-only">{{ texts.removeAccountFilter }}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                }
            </div>
            <div class="grid empty:hidden" aria-live="polite">
                @if (goneNotice()) {
                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <zx-alert variant="warning" data-testid="person-gone">{{ texts.personGone }}</zx-alert>
                        </div>
                    </div>
                }
            </div>
            @if (state.list.state().status === "error" && !personGone()) {
                <zx-error-state
                    [compact]="true"
                    [error]="state.list.state().error"
                    [message]="texts.failed"
                    (retry)="state.load(params())"
                />
            } @else if (state.list.state().data; as page) {
                @if (page.data.length === 0) {
                    @if (filtered()) {
                        <zx-empty-state
                            icon="filter_alt_off"
                            [title]="emptyTitle()"
                            [message]="texts.emptyFilteredMessage"
                        >
                            <button
                                type="button"
                                [class]="secondaryClasses"
                                data-testid="clear-filters"
                                (click)="clearFilters()"
                            >
                                {{ texts.clearFilters }}
                            </button>
                        </zx-empty-state>
                    } @else {
                        <zx-empty-state icon="request_quote" [title]="texts.emptyTitle" [message]="texts.emptyMessage">
                            @if (canWrite()) {
                                <a
                                    [class]="primaryClasses"
                                    routerLink="/personas/deudas/nueva"
                                    data-testid="empty-register-debt"
                                    >{{ registerLabel }}</a
                                >
                            }
                        </zx-empty-state>
                    }
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.region"
                    >
                        @for (item of page.data; track item.id; let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(index)" data-testid="debt-item">
                                <zx-personal-debt-row [debt]="item" />
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <zx-pagination
                            [page]="page.page"
                            [totalPages]="page.totalPages"
                            [label]="texts.pagination"
                            (pageChange)="goToPage($event)"
                        />
                    }
                }
            } @else if (!personGone()) {
                <zx-skeleton kind="list" [rows]="4" />
            }
        </section>
    `,
})
export class DebtsListPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly auth = inject(AuthService);
    private readonly overview = inject(PeopleOverview);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private seenRefreshes = this.overview.refreshes();
    private loadedPerson: string | null | undefined;
    private loadedAccount: string | null | undefined;

    protected readonly state = inject(DebtsListState);
    protected readonly texts = PEOPLE_TEXTS.debts;
    protected readonly registerLabel = PEOPLE_TEXTS.registerDebt;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly stateOptions: readonly ChipOption[] = (
        Object.keys(PEOPLE_TEXTS.debts.states) as DebtStateParam[]
    ).map((value) => ({ value, label: PEOPLE_TEXTS.debts.states[value] }));
    protected readonly params = computed(() => parseDebtListParams(this.query()));
    protected readonly canWrite = computed(() => canWritePeople(this.auth.role()));
    protected readonly filtered = computed(
        () => this.params().state !== "activas" || this.params().personId !== null || this.params().accountId !== null,
    );
    protected readonly accountChip = computed(() => {
        const id = this.params().accountId;
        const name = this.state.accounts.state().data?.find((account) => account.id === id)?.name;
        return name === undefined ? PEOPLE_TEXTS.debts.accountFilterUnknown : PEOPLE_TEXTS.debts.accountFilter(name);
    });
    protected readonly emptyTitle = computed(() =>
        this.params().accountId !== null && this.params().state === "activas"
            ? PEOPLE_TEXTS.debts.emptyAccount
            : PEOPLE_TEXTS.debts.emptyFilteredTitle(this.stateLabel()),
    );
    protected readonly stateLabel = computed(() => PEOPLE_TEXTS.debts.states[this.params().state].toLowerCase());
    protected readonly personGone = computed(() => {
        const list = this.state.list.state();
        return (
            list.status === "error" &&
            list.error instanceof ApiError &&
            list.error.status === 404 &&
            this.params().personId !== null
        );
    });
    protected readonly goneNotice = signal(false);
    protected readonly personOptions = computed<SelectOption[]>(() => [
        { value: "", label: PEOPLE_TEXTS.debts.allPeople },
        ...(this.state.people.state().data ?? []).map((person) => ({ value: person.id, label: person.name })),
    ]);

    constructor() {
        effect(() => {
            const params = this.params();
            untracked(() => {
                if (this.loadedPerson === undefined || this.loadedPerson !== params.personId) {
                    this.loadedPerson = params.personId;
                    this.state.loadPeople(params.personId);
                }
                if (params.accountId !== null && this.loadedAccount !== params.accountId) {
                    this.state.loadAccounts();
                }
                this.loadedAccount = params.accountId;
                this.state.load(params);
            });
        });
        effect(() => {
            const count = this.overview.refreshes();
            if (count !== this.seenRefreshes) {
                this.seenRefreshes = count;
                untracked(() => {
                    this.state.reload();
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
        // Una persona que el servidor ya no conoce deja de ser un filtro: se quita de la URL y el aviso se queda.
        effect(() => {
            if (this.personGone()) {
                const params = this.params();
                untracked(() => {
                    this.goneNotice.set(true);
                    void this.navigate({ ...params, personId: null, page: 1 }, true);
                });
            }
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected changeState(value: string): void {
        this.goneNotice.set(false);
        void this.navigate({ ...this.params(), state: value as DebtStateParam, page: 1 });
    }

    protected changePerson(value: string): void {
        this.goneNotice.set(false);
        void this.navigate({ ...this.params(), personId: value === "" ? null : value, page: 1 });
    }

    protected clearFilters(): void {
        this.goneNotice.set(false);
        void this.navigate({ state: "activas", personId: null, accountId: null, page: 1 });
    }

    protected removeAccountFilter(): void {
        this.goneNotice.set(false);
        void this.navigate({ ...this.params(), accountId: null, page: 1 });
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    private navigate(params: DebtListParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeDebtListParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
