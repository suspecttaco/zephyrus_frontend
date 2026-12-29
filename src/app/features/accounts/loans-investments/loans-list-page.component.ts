import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    buttonClasses,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    modalLink,
    SectionTabsComponent,
    SkeletonComponent,
    type ChipOption,
    type SectionTab,
    MovementsPagerComponent,
} from "@app/shared";
import { contextFor, roleStateOf } from "./group-context";
import { consumeHogar } from "./hogar-param";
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
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const MAX_STAGGER = 8;

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const PILL = `inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition duration-state-change ${FOCUS}`;
const OUTLINE = `${PILL} border border-outline-variant bg-surface px-gutter-md text-on-surface hover:bg-surface-container`;
const PRIMARY = `${PILL} bg-primary px-gutter-lg text-on-primary hover:opacity-95`;

@Component({
    selector: "zx-loans-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        LoanRowComponent,
        MovementsPagerComponent,
        RouterLink,
        SectionTabsComponent,
        SkeletonComponent,
        LimitNoticeComponent,
        CreateLinkComponent,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <div>
                <a
                    class="inline-flex min-h-11 items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0"
                    [routerLink]="groupLink()"
                    data-testid="back-to-group"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                    <span>{{ texts.backToGroup }}</span>
                </a>
            </div>

            <section
                class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
                data-testid="loans-opening"
            >
                <div class="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        @if (kicker(); as text) {
                            <span
                                class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                                data-testid="loans-kicker"
                                >{{ text }}</span
                            >
                        }
                        <h1 class="font-headline text-headline-lg text-balance text-on-surface">
                            {{ frame.loansTitle }}
                        </h1>
                        <p class="font-body text-body-md text-pretty text-on-surface-variant" data-testid="help">
                            {{ frame.loansHelp }}
                        </p>
                    </div>
                    @if (ready()) {
                        <div class="flex shrink-0 flex-wrap items-center gap-gutter-sm">
                            <button
                                type="button"
                                [class]="outlineClasses"
                                data-testid="refresh"
                                [attr.aria-busy]="state.busy() ? 'true' : null"
                                (click)="state.reload()"
                            >
                                <span
                                    class="material-symbols-outlined text-[18px]"
                                    [class.animate-spin]="state.busy()"
                                    [class.motion-reduce:animate-none]="state.busy()"
                                    aria-hidden="true"
                                    >refresh</span
                                >
                                <span>{{ refreshLabel }}</span>
                            </button>
                            @if (ctx().canWrite) {
                                <zx-create-link
                                    [link]="loanLink"
                                    [linkClass]="primaryClasses"
                                    [blockedBy]="loansLimit.blockedBy()"
                                    testId="register"
                                >
                                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                                    <span>{{ frame.registerLoan }}</span>
                                </zx-create-link>
                            }
                        </div>
                    }
                </div>
                <zx-section-tabs idPrefix="li-tab" active="loans" [items]="tabs" [ariaLabel]="texts.tabsLabel" />
            </section>

            @if (active.status() === "error") {
                <zx-error-state (retry)="active.refresh()" />
            } @else if (active.status() === "idle" || active.status() === "loading" || consuming()) {
                <zx-skeleton kind="card" [rows]="3" />
            } @else if (active.activeId() === null) {
                <zx-empty-state icon="family_restroom" [title]="frame.noHouseTitle" [message]="frame.noHouseMessage">
                    <a [class]="secondaryClasses" routerLink="/grupo">{{ frame.goToGroup }}</a>
                </zx-empty-state>
            } @else {
                <div class="grid empty:hidden" aria-live="polite">
                    @if (readOnly()) {
                        <div class="zx-pane zx-pane-in-forward">
                            <div class="min-h-0">
                                <zx-alert variant="info" icon="visibility" data-testid="read-only-note">{{
                                    frame.readOnlyNote
                                }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>
                @if (roleState() === "failed") {
                    <zx-error-state
                        [compact]="true"
                        [title]="frame.rosterError"
                        [message]="reviewLabel"
                        (retry)="retryRoster()"
                        data-testid="roster-error"
                    />
                }
                <zx-limit-notice [usage]="loansLimit" />
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    aria-labelledby="loans-list-heading"
                    [attr.aria-busy]="state.list.state().status === 'loading'"
                >
                    <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                        <h2 id="loans-list-heading" class="font-headline text-title-lg text-on-surface">
                            {{ texts.listTitle }}
                        </h2>
                        @if (state.list.state().data; as page) {
                            <span
                                class="font-label text-label-md text-on-surface-variant tabular-nums"
                                data-testid="total"
                                >{{ texts.total(page.total) }}</span
                            >
                        }
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <zx-chip-group
                            [soft]="true"
                            [label]="texts.stateLabel"
                            [options]="stateOptions"
                            [value]="params().state"
                            (valueChange)="changeState($event)"
                        />
                        <zx-chip-group
                            [soft]="true"
                            [label]="texts.participationLabel"
                            [options]="participationOptions"
                            [value]="params().participation"
                            (valueChange)="changeParticipation($event)"
                        />
                    </div>
                    @if (state.list.state().status === "error") {
                        <zx-error-state [compact]="true" [error]="state.list.state().error" (retry)="state.reload()" />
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
                                        <zx-create-link
                                            [link]="loanLink"
                                            [linkClass]="primaryButton"
                                            [blockedBy]="loansLimit.blockedBy()"
                                            >{{ frame.registerLoan }}</zx-create-link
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
                                    <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                        <zx-loan-row [loan]="item" />
                                    </li>
                                }
                            </ul>
                            @if (page.totalPages > 1) {
                                <zx-movements-pager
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
                <p class="m-0 font-body text-body-md text-on-surface-variant" data-testid="balances-note">
                    {{ texts.balancesNote }}
                    <a
                        class="ml-1 inline-flex min-h-11 items-center font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0"
                        routerLink="/balances"
                        >{{ texts.viewBalances }}</a
                    >
                </p>
            }
        </div>
    `,
})
export class LoansListPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    protected readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly state = inject(LoansListState);
    protected readonly texts = LI_TEXTS.loans;
    protected readonly frame = LI_TEXTS.frame;
    protected readonly refreshLabel = LI_TEXTS.refresh;
    protected readonly reviewLabel = LI_TEXTS.unknown.review;
    protected readonly primaryClasses = PRIMARY;
    protected readonly outlineClasses = OUTLINE;
    protected readonly primaryButton = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly loanLink = modalLink("prestamo", "nuevo");
    protected readonly tabs: readonly SectionTab[] = [
        { key: "loans", label: LI_TEXTS.frame.tabLoans, path: "/prestamos" },
        { key: "investments", label: LI_TEXTS.frame.tabInvestments, path: "/inversiones" },
    ];
    protected readonly consuming = consumeHogar();
    protected readonly ready = computed(
        () => this.active.status() === "ready" && this.active.activeId() !== null && !this.consuming(),
    );
    protected readonly groupLink = computed(() => {
        const id = this.active.activeId();
        return id === null ? ["/grupo"] : ["/grupo", id];
    });
    protected readonly kicker = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? null : LI_TEXTS.loans.kicker(name);
    });
    protected readonly stateOptions: readonly ChipOption[] = (
        Object.keys(LI_TEXTS.loans.stateOptions) as LoanStateParam[]
    ).map((value) => ({ value, label: LI_TEXTS.loans.stateOptions[value] }));
    protected readonly participationOptions: readonly ChipOption[] = (
        Object.keys(LI_TEXTS.loans.participationOptions) as LoanParticipationParam[]
    ).map((value) => ({ value, label: LI_TEXTS.loans.participationOptions[value] }));

    protected readonly params = computed(() => parseLoanListParams(this.query()));
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly roleState = computed(() => roleStateOf(this.directory, this.active.activeId()));
    protected readonly readOnly = computed(
        () => this.ready() && (this.auth.role() === "READER" || (this.roleState() === "ready" && !this.ctx().canWrite)),
    );
    protected readonly filtered = computed(
        () => this.params().state !== "activos" || this.params().participation !== "todos",
    );

    protected readonly loansLimit = limitUsage({
        resources: ["loans"],
        groupId: () => this.active.activeId(),
        enabled: () => this.ctx().canWrite,
    });

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            if (this.ready() && id !== null) {
                untracked(() => {
                    this.directory.requestRosters([id]);
                });
            }
        });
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

    protected retryRoster(): void {
        const id = this.active.activeId();
        if (id !== null) {
            this.directory.invalidateRoster(id);
            this.directory.requestRosters([id]);
        }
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
