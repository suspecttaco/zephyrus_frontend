import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    Injector,
    signal,
    untracked,
    viewChild,
    type AnimationCallbackEvent,
    ElementRef,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { isUuid, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    Block,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    ConfirmDialogService,
    ErrorStateComponent,
    formatMoney,
    leavePane,
    MoneyPipe,
    PageHeaderComponent,
    SkeletonComponent,
    TabsComponent,
    ToastService,
    ValueFlashDirective,
    type TabOption,
} from "@app/shared";
import type { Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { ContributePanelComponent } from "./contribute-panel.component";
import { ContributionsListComponent } from "./contributions-list.component";
import { contextFor, roleStateOf } from "./group-context";
import { InvestmentDetailState } from "./investment-detail-state.service";
import { InvestmentMutations } from "./investments-mutations.service";
import { InvestmentStatusComponent } from "./loan-status.component";
import type { LiOutcome } from "./li-outcome";
import {
    canContribute,
    canRegisterReturn,
    describeFunds,
    formatRate,
    type ContributionResult,
    type CreateContributionBody,
    type CreateReturnBody,
    type ReturnResult,
} from "./loans-investments-model";
import {
    clampPage,
    needsNormalizing,
    parseInvestmentDetailParams,
    serializeInvestmentDetailParams,
    type DetailViewParam,
    type InvestmentDetailParams,
} from "./loans-investments-params";
import { LI_TEXTS } from "./loans-investments-texts";
import { MemberContributionsComponent } from "./member-contributions.component";
import { ReturnPanelComponent } from "./return-panel.component";
import { ReturnsListComponent } from "./returns-list.component";
import { ReturnValueComponent } from "./return-value.component";

const BACK_LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const TAB_PREFIX = "investment-tab";

interface Notice {
    variant: "error" | "warning";
    text: string;
    review: boolean;
}

type Panel = "contribute" | "return";

@Component({
    selector: "zx-investment-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CardDirective,
        ContributePanelComponent,
        ContributionsListComponent,
        ErrorStateComponent,
        InvestmentStatusComponent,
        MemberContributionsComponent,
        MoneyPipe,
        PageHeaderComponent,
        ReturnPanelComponent,
        ReturnsListComponent,
        ReturnValueComponent,
        RouterLink,
        SkeletonComponent,
        TabsComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <a [class]="backClasses" routerLink="/inversiones">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
            {{ shared.backToInvestments }}
        </a>

        @if (invalidId) {
            <zx-error-state
                icon="search_off"
                [title]="texts.notFoundTitle"
                [message]="texts.notFoundMessage"
                [retryable]="false"
            >
                <a [class]="secondaryClasses" routerLink="/inversiones">{{ texts.goToList }}</a>
            </zx-error-state>
        } @else if (forbidden()) {
            <zx-error-state
                icon="lock"
                [title]="texts.noAccessTitle"
                [message]="texts.noAccessMessage"
                [retryable]="false"
            >
                <a [class]="secondaryClasses" routerLink="/inversiones">{{ texts.goToList }}</a>
            </zx-error-state>
        } @else if (state.investment.state().status === "error") {
            <zx-error-state [error]="state.investment.state().error" (retry)="state.reloadInvestment()" />
        } @else if (investment(); as data) {
            <zx-page-header [title]="data.name">
                <button
                    zxPageActions
                    type="button"
                    data-testid="refresh"
                    [class]="secondaryClasses"
                    [attr.aria-busy]="state.busy() ? 'true' : null"
                    (click)="refreshAll()"
                >
                    <span
                        class="material-symbols-outlined text-title-md"
                        [class.animate-spin]="state.busy()"
                        [class.motion-reduce:animate-none]="state.busy()"
                        aria-hidden="true"
                        >refresh</span
                    >
                    {{ shared.refresh }}
                </button>
            </zx-page-header>

            <section zxCard class="zx-item-in flex flex-col gap-gutter-md" style="--zx-index: 1">
                <zx-investment-status [status]="data.status" />
                <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
                    <span class="flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.invested }}</span>
                        <span
                            class="font-mono text-headline-md tabular-nums text-on-surface"
                            data-testid="detail-invested"
                            [zxValueFlash]="data.investedInCents"
                            >{{ data.investedInCents | zxMoney }}</span
                        >
                    </span>
                    <span class="flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.returns }}</span>
                        <zx-return-value [amount]="data.totalReturnInCents" data-testid="detail-returns" />
                    </span>
                    @if (data.expectedReturn !== null) {
                        <span class="flex flex-col gap-gutter-xs">
                            <span class="font-label text-label-md text-on-surface-variant">{{ texts.expected }}</span>
                            <span class="font-mono text-mono-md tabular-nums" data-testid="detail-rate">{{
                                texts.expectedValue(rateText(data.expectedReturn))
                            }}</span>
                        </span>
                    }
                </div>
                <zx-alert variant="info" icon="info" data-testid="investment-notice">{{ texts.notice }}</zx-alert>
            </section>

            <section zxCard class="flex flex-col gap-gutter-md" aria-labelledby="investment-actions-heading">
                <h2 id="investment-actions-heading" class="font-headline text-title-lg text-on-surface">
                    {{ texts.actionsTitle }}
                </h2>
                @if (roleState() === "failed") {
                    <zx-error-state
                        [compact]="true"
                        [title]="frame.rosterError"
                        [message]="unknown.review"
                        (retry)="retryRoster()"
                        data-testid="roster-error"
                    />
                }
                @if (roleKnown()) {
                    @if (!mayContribute()) {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="contribute-hint">
                            {{ texts.contribute.cannot }}
                        </p>
                    }
                    @if (!mayReturn()) {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="return-hint">
                            {{ texts.returnPanel.cannot }}
                        </p>
                    }
                }
                @if (mayContribute() || mayReturn()) {
                    <div
                        class="flex flex-col gap-gutter-sm sm:flex-row sm:flex-wrap"
                        role="group"
                        [attr.aria-label]="texts.actionsTitle"
                    >
                        @if (mayContribute()) {
                            <button
                                #openContribute
                                zxButton
                                type="button"
                                data-testid="open-contribute"
                                [attr.aria-expanded]="panel() === 'contribute'"
                                [loading]="busy() === 'contribute'"
                                [loadingLabel]="shared.working"
                                [blocked]="busy() === 'return'"
                                (click)="toggle('contribute')"
                            >
                                {{ texts.contribute.open }}
                            </button>
                        }
                        @if (mayReturn()) {
                            <button
                                #openReturn
                                zxButton
                                type="button"
                                variant="secondary"
                                data-testid="open-return"
                                [attr.aria-expanded]="panel() === 'return'"
                                [loading]="busy() === 'return'"
                                [loadingLabel]="shared.working"
                                [blocked]="busy() === 'contribute'"
                                (click)="toggle('return')"
                            >
                                {{ texts.returnPanel.open }}
                            </button>
                        }
                    </div>
                    <zx-contribute-panel
                        [open]="panel() === 'contribute'"
                        [busy]="busy() === 'contribute'"
                        [accounts]="accounts.state().data"
                        [loadFailed]="accounts.state().status === 'error'"
                        [amountError]="amountError()"
                        [accountError]="accountError()"
                        (contribute)="contribute($event)"
                        (closed)="closePanel()"
                        (retryAccounts)="loadAccounts()"
                    />
                    <zx-return-panel
                        [open]="panel() === 'return'"
                        [busy]="busy() === 'return'"
                        (register)="registerReturn($event)"
                        (closed)="closePanel()"
                    />
                }
                <div class="grid empty:hidden" aria-live="polite" data-testid="notice-region">
                    @if (notice(); as current) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="flex min-h-0 flex-col gap-gutter-sm">
                                <zx-alert [variant]="current.variant" data-testid="notice">{{ current.text }}</zx-alert>
                                @if (current.review) {
                                    <button
                                        type="button"
                                        class="w-fit"
                                        [class]="secondaryClasses"
                                        data-testid="review"
                                        (click)="review()"
                                    >
                                        {{ unknown.review }}
                                    </button>
                                }
                            </div>
                        </div>
                    }
                </div>
            </section>

            <zx-member-contributions
                [state]="state.aggregate.state()"
                [investedInCents]="data.investedInCents"
                (retry)="state.reloadAggregate()"
            />

            <section
                class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
                aria-labelledby="investment-lists-heading"
            >
                <h2 id="investment-lists-heading" class="font-headline text-title-lg text-on-surface">
                    {{ texts.tabsLabel }}
                </h2>
                <zx-tabs
                    [idPrefix]="tabPrefix"
                    [label]="texts.tabsLabel"
                    [options]="tabOptions"
                    [value]="params().view"
                    (valueChange)="changeView($event)"
                />
                <div role="tabpanel" id="investment-panel" [attr.aria-labelledby]="tabPrefix + '-' + params().view">
                    @if (params().view === "aportes") {
                        <zx-contributions-list
                            [state]="state.contributions.state()"
                            (retry)="state.reloadContributions()"
                            (pageChange)="goToPage($event)"
                        />
                    } @else {
                        <zx-returns-list
                            [state]="state.returns.state()"
                            (retry)="state.reloadReturns()"
                            (pageChange)="goToPage($event)"
                        />
                    }
                </div>
            </section>
        } @else {
            <zx-skeleton kind="card" [rows]="4" />
        }
    `,
})
export class InvestmentDetailPageComponent {
    private readonly mutations = inject(InvestmentMutations);
    private readonly accountsApi = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly toasts = inject(ToastService);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly injector = inject(Injector);
    private readonly investmentId = this.route.snapshot.paramMap.get("id") ?? "";
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly openContribute = viewChild<unknown, ElementRef<HTMLButtonElement>>("openContribute", {
        read: ElementRef,
    });
    private readonly openReturn = viewChild<unknown, ElementRef<HTMLButtonElement>>("openReturn", { read: ElementRef });

    protected readonly state = inject(InvestmentDetailState);
    protected readonly texts = LI_TEXTS.investmentDetail;
    protected readonly shared = LI_TEXTS;
    protected readonly frame = LI_TEXTS.frame;
    protected readonly unknown = LI_TEXTS.unknown;
    protected readonly backClasses = BACK_LINK;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly tabOptions: readonly TabOption[] = [
        { value: "aportes", label: LI_TEXTS.investmentDetail.tabContributions, controls: "investment-panel" },
        { value: "rendimientos", label: LI_TEXTS.investmentDetail.tabReturns, controls: "investment-panel" },
    ];
    protected readonly invalidId = !isUuid(this.investmentId);
    protected readonly accounts = new Block<Account[]>();
    protected readonly panel = signal<Panel | null>(null);
    protected readonly busy = signal<Panel | null>(null);
    protected readonly notice = signal<Notice | null>(null);
    protected readonly amountError = signal<string | null>(null);
    protected readonly accountError = signal<string | null>(null);

    protected readonly params = computed(() => parseInvestmentDetailParams(this.query()));
    protected readonly investment = computed(() => this.state.investment.state().data);
    protected readonly forbidden = computed(() => {
        const { status, error } = this.state.investment.state();
        return status === "error" && error instanceof ApiError && error.status === 403;
    });
    private readonly groupId = computed(() => this.investment()?.groupId ?? null);
    protected readonly roleState = computed(() => roleStateOf(this.directory, this.groupId()));
    private readonly ctx = computed(() => contextFor(this.auth, this.directory, this.groupId()));
    protected readonly roleKnown = computed(
        () => this.roleState() === "ready" || this.auth.role() === "HOUSEHOLD_ADMIN" || this.auth.role() === "READER",
    );
    protected readonly mayContribute = computed(() => canContribute(this.ctx()));
    protected readonly mayReturn = computed(() => canRegisterReturn(this.ctx()));

    constructor() {
        if (!this.invalidId) {
            this.state.open(this.investmentId);
        }
        effect(() => {
            const id = this.groupId();
            if (id !== null) {
                untracked(() => {
                    this.directory.requestRosters([id]);
                });
            }
        });
        effect(() => {
            const { view, page } = this.params();
            if (this.invalidId) {
                return;
            }
            untracked(() => {
                if (view === "aportes") {
                    this.state.reloadContributions(page);
                } else {
                    this.state.reloadReturns(page);
                }
            });
        });
        effect(() => {
            const raw = this.query();
            const params = this.params();
            if (needsNormalizing(raw, serializeInvestmentDetailParams(params))) {
                untracked(() => {
                    void this.navigate(params, true);
                });
            }
        });
        effect(() => {
            const block =
                this.params().view === "aportes" ? this.state.contributions.state() : this.state.returns.state();
            const params = this.params();
            if (block.status !== "ready" || block.data === null) {
                return;
            }
            const target = clampPage(params.page, block.data.totalPages);
            if (target !== params.page) {
                untracked(() => {
                    void this.navigate({ ...params, page: target }, true);
                });
            }
        });
        effect(() => {
            const open = this.panel();
            const allowed = open === "contribute" ? this.mayContribute() : open === "return" ? this.mayReturn() : true;
            if (!allowed) {
                untracked(() => {
                    this.panel.set(null);
                });
            }
        });
    }

    protected rateText(rate: number): string {
        return formatRate(rate);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected retryRoster(): void {
        const id = this.groupId();
        if (id !== null) {
            this.directory.invalidateRoster(id);
            this.directory.requestRosters([id]);
        }
    }

    protected refreshAll(): void {
        if (!this.state.investment.loading()) {
            this.state.reloadInvestment();
        }
        if (!this.state.aggregate.loading()) {
            this.state.reloadAggregate();
        }
        this.reloadList();
    }

    protected changeView(value: string): void {
        const view: DetailViewParam = value === "rendimientos" ? "rendimientos" : "aportes";
        if (view !== this.params().view) {
            void this.navigate({ view, page: 1 });
        }
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    protected toggle(next: Panel): void {
        this.notice.set(null);
        if (this.panel() === next) {
            this.closePanel();
            return;
        }
        this.panel.set(next);
        if (next === "contribute") {
            this.amountError.set(null);
            this.accountError.set(null);
            this.loadAccounts();
        }
    }

    protected closePanel(): void {
        const was = this.panel();
        this.panel.set(null);
        afterNextRender(
            () => {
                (was === "return" ? this.openReturn() : this.openContribute())?.nativeElement.focus();
            },
            { injector: this.injector },
        );
    }

    protected loadAccounts(): void {
        this.accounts.load(this.accountsApi.list());
    }

    protected review(): void {
        this.notice.set(null);
        this.state.reloadInvestment();
        this.state.reloadAggregate();
        this.reloadList();
    }

    protected async contribute(body: CreateContributionBody): Promise<void> {
        const current = this.investment();
        if (current === null || this.busy() !== null) {
            return;
        }
        this.notice.set(null);
        this.amountError.set(null);
        this.accountError.set(null);
        this.busy.set("contribute");
        try {
            const outcome = await this.mutations.contribute(current.id, body);
            if (outcome.kind === "ok") {
                this.afterContribution(outcome.value);
                return;
            }
            this.failContribution(outcome, body);
        } finally {
            this.busy.set(null);
        }
    }

    protected async registerReturn(body: CreateReturnBody): Promise<void> {
        const current = this.investment();
        if (current === null || this.busy() !== null) {
            return;
        }
        if (body.amountInCents < 0) {
            const accepted = await this.confirm.confirm({
                title: this.texts.returnPanel.lossTitle,
                message: this.texts.returnPanel.lossMessage(formatMoney(-body.amountInCents)),
                confirmLabel: this.texts.returnPanel.lossConfirm,
                cancelLabel: LI_TEXTS.cancel,
                destructive: true,
                icon: "trending_down",
            });
            if (!accepted) {
                return;
            }
        }
        this.notice.set(null);
        this.busy.set("return");
        try {
            const outcome = await this.mutations.registerReturn(current.id, body);
            if (outcome.kind === "ok") {
                this.afterReturn(outcome.value);
                return;
            }
            this.failGeneric(outcome, current.groupId);
        } finally {
            this.busy.set(null);
        }
    }

    private afterContribution(result: ContributionResult): void {
        this.toasts.show({ variant: "success", message: this.texts.contribute.done });
        this.panel.set(null);
        this.state.investment.update((item) => ({ ...item, investedInCents: result.investedInCents }));
        this.state.reloadInvestment();
        this.state.reloadAggregate();
        this.loadAccounts();
        this.showFirstPage("aportes");
    }

    private afterReturn(result: ReturnResult): void {
        this.toasts.show({ variant: "success", message: this.texts.returnPanel.done });
        this.panel.set(null);
        this.state.investment.update((item) => ({ ...item, totalReturnInCents: result.totalReturnInCents }));
        this.state.reloadInvestment();
        this.showFirstPage("rendimientos");
    }

    // Lo nuevo aparece primero: si se mira otra página o pestaña, la lista vuelve a su primera página.
    private showFirstPage(view: DetailViewParam): void {
        const params = this.params();
        if (params.view !== view || params.page !== 1) {
            void this.navigate({ view, page: 1 });
            return;
        }
        this.reloadList();
    }

    private reloadList(): void {
        const { view, page } = this.params();
        if (view === "aportes") {
            this.state.reloadContributions(page);
        } else {
            this.state.reloadReturns(page);
        }
    }

    private failContribution(outcome: Exclude<LiOutcome<unknown>, { kind: "ok" }>, body: CreateContributionBody): void {
        if (outcome.kind === "funds") {
            const name = this.accounts.state().data?.find((account) => account.id === body.accountId)?.name ?? "";
            this.amountError.set(describeFunds(outcome.error, name));
            return;
        }
        if (outcome.kind === "unprocessable") {
            this.accountError.set(this.texts.contribute.unprocessable);
            this.loadAccounts();
            return;
        }
        this.failGeneric(outcome, this.investment()?.groupId ?? null);
    }

    private failGeneric(outcome: Exclude<LiOutcome<unknown>, { kind: "ok" }>, groupId: string | null): void {
        switch (outcome.kind) {
            case "forbidden":
                this.notice.set({ variant: "error", text: this.texts.forbidden, review: false });
                if (groupId !== null) {
                    this.directory.invalidateRoster(groupId);
                    this.directory.requestRosters([groupId]);
                }
                return;
            case "validation":
            case "throttled":
                this.notice.set({ variant: "error", text: describeApiError(outcome.error), review: false });
                return;
            case "unknown":
                this.notice.set({
                    variant: "warning",
                    text: LI_TEXTS.unknown.message(
                        this.busy() === "return" ? LI_TEXTS.unknown.returns : LI_TEXTS.unknown.contributions,
                    ),
                    review: true,
                });
                return;
            default:
                this.notice.set({ variant: "error", text: this.texts.generic, review: false });
        }
    }

    private navigate(params: InvestmentDetailParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeInvestmentDetailParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
