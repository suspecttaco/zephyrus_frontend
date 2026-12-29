import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    modalLink,
    SectionTabsComponent,
    SkeletonComponent,
    type SectionTab,
    MovementsPagerComponent,
} from "@app/shared";
import { contextFor, roleStateOf } from "./group-context";
import { consumeHogar } from "./hogar-param";
import { InvestmentCardComponent } from "./investment-card.component";
import { InvestmentsListState } from "./investments-list-state.service";
import {
    clampPage,
    needsNormalizing,
    parseInvestmentListParams,
    serializeInvestmentListParams,
} from "./loans-investments-params";
import { LI_TEXTS } from "./loans-investments-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const MAX_STAGGER = 8;

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const PILL = `inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition duration-state-change ${FOCUS}`;
const OUTLINE = `${PILL} border border-outline-variant bg-surface px-gutter-md text-on-surface hover:bg-surface-container`;
const PRIMARY = `${PILL} bg-primary px-gutter-lg text-on-primary hover:opacity-95`;

@Component({
    selector: "zx-investments-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        InvestmentCardComponent,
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
                data-testid="investments-opening"
            >
                <div class="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        @if (kicker(); as text) {
                            <span
                                class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                                data-testid="investments-kicker"
                                >{{ text }}</span
                            >
                        }
                        <h1 class="font-headline text-headline-lg text-balance text-on-surface">
                            {{ frame.investmentsTitle }}
                        </h1>
                        <p class="font-body text-body-md text-pretty text-on-surface-variant" data-testid="help">
                            {{ frame.investmentsHelp }}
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
                            @if (ctx().manager) {
                                <zx-create-link
                                    [link]="investmentLink"
                                    [linkClass]="primaryClasses"
                                    [blockedBy]="investmentsLimit.blockedBy()"
                                    testId="register"
                                >
                                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                                    <span>{{ frame.registerInvestment }}</span>
                                </zx-create-link>
                            }
                        </div>
                    }
                </div>
                <zx-section-tabs idPrefix="li-tab" active="investments" [items]="tabs" [ariaLabel]="texts.tabsLabel" />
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
                <zx-limit-notice [usage]="investmentsLimit" />
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    aria-labelledby="investments-list-heading"
                    [attr.aria-busy]="state.list.state().status === 'loading'"
                >
                    <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                        <h2 id="investments-list-heading" class="font-headline text-title-lg text-on-surface">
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
                    @if (state.list.state().status === "error") {
                        <zx-error-state [compact]="true" [error]="state.list.state().error" (retry)="state.reload()" />
                    } @else if (state.list.state().data; as page) {
                        @if (page.data.length === 0) {
                            <zx-empty-state
                                icon="trending_up"
                                [title]="texts.emptyList"
                                [message]="texts.emptyListMessage"
                            >
                                @if (ctx().manager) {
                                    <zx-create-link
                                        [link]="investmentLink"
                                        [linkClass]="primaryButton"
                                        [blockedBy]="investmentsLimit.blockedBy()"
                                        testId="empty-register"
                                        >{{ frame.registerInvestment }}</zx-create-link
                                    >
                                } @else if (roleReady()) {
                                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="only-admin">
                                        {{ texts.onlyAdmin }}
                                    </p>
                                }
                            </zx-empty-state>
                        } @else {
                            <ul
                                class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                                [attr.aria-label]="texts.listRegion"
                            >
                                @for (item of page.data; track item.id; let index = $index) {
                                    <li class="zx-item-in group/row" [style.--zx-index]="stagger(index)">
                                        <zx-investment-card [investment]="item" />
                                    </li>
                                }
                            </ul>
                            @if (!ctx().manager && roleReady()) {
                                <p class="m-0 text-body-md text-on-surface-variant" data-testid="only-admin">
                                    {{ texts.onlyAdmin }}
                                </p>
                            }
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
            }
        </div>
    `,
})
export class InvestmentsListPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    protected readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly state = inject(InvestmentsListState);
    protected readonly texts = LI_TEXTS.investments;
    protected readonly frame = LI_TEXTS.frame;
    protected readonly refreshLabel = LI_TEXTS.refresh;
    protected readonly reviewLabel = LI_TEXTS.unknown.review;
    protected readonly primaryClasses = PRIMARY;
    protected readonly outlineClasses = OUTLINE;
    protected readonly primaryButton = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly investmentLink = modalLink("inversion", "nueva");
    protected readonly tabs: readonly SectionTab[] = [
        { key: "loans", label: LI_TEXTS.frame.tabLoans, path: "/prestamos" },
        { key: "investments", label: LI_TEXTS.frame.tabInvestments, path: "/inversiones" },
    ];
    protected readonly consuming = consumeHogar();
    protected readonly ready = computed(
        () => this.active.status() === "ready" && this.active.activeId() !== null && !this.consuming(),
    );
    protected readonly kicker = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? null : LI_TEXTS.loans.kicker(name);
    });
    protected readonly groupLink = computed(() => {
        const id = this.active.activeId();
        return id === null ? ["/grupo"] : ["/grupo", id];
    });
    protected readonly roleState = computed(() => roleStateOf(this.directory, this.active.activeId()));
    protected readonly readOnly = computed(
        () => this.ready() && (this.auth.role() === "READER" || (this.roleState() === "ready" && !this.ctx().canWrite)),
    );
    protected readonly params = computed(() => parseInvestmentListParams(this.query()));
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly roleReady = computed(() => this.roleState() === "ready");

    protected readonly investmentsLimit = limitUsage({
        resources: ["investments"],
        groupId: () => this.active.activeId(),
        enabled: () => this.ctx().manager,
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
            const { page } = this.params();
            if (id === null || this.active.status() !== "ready" || this.query().has("hogar")) {
                return;
            }
            untracked(() => {
                this.state.load(page);
            });
        });
        effect(() => {
            const raw = this.query();
            const params = this.params();
            if (needsNormalizing(raw, serializeInvestmentListParams(params))) {
                untracked(() => {
                    void this.navigate(params.page, true);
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
                    void this.navigate(target, true);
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

    protected goToPage(page: number): void {
        void this.navigate(page);
    }

    private navigate(page: number, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeInvestmentListParams({ page }),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
