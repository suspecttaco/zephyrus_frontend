import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    PageHeaderComponent,
    SkeletonComponent,
    TabsComponent,
    type TabOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { chargedDebt, isCredit, type Account, type AccountSummary } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import type { CardPaymentPage, StatementCycleView } from "./cutoff-model";
import { clampPage, parseCycleParams, serializeCycleParams, type CycleParams, type CycleView } from "./cutoff-params";
import { CutoffStripComponent } from "./cutoff-strip.component";
import { CutoffsApi } from "./cutoffs-api.service";
import { CUTOFF_TEXTS } from "./cutoffs-texts";
import { CycleCardComponent } from "./cycle-card.component";
import { CycleMovementsComponent } from "./cycle-movements.component";
import { CycleProjectedComponent } from "./cycle-projected.component";
import { CycleTotalsComponent } from "./cycle-totals.component";
import { PayLinkComponent } from "./pay-link.component";
import { PaymentsHistoryComponent } from "./payments-history.component";

const PAGE_SIZE = 20;
const LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const TAB_OPTIONS: TabOption[] = [
    { value: "ciclo", label: CUTOFF_TEXTS.tabCycle, controls: "cycle-panel-ciclo" },
    { value: "pagos", label: CUTOFF_TEXTS.tabPayments, controls: "cycle-panel-pagos" },
];

type Focus = "title" | "movements" | "payments" | null;

function statusOf(error: unknown): number {
    return error instanceof ApiError ? error.status : 0;
}

function isCycleDateError(error: unknown): boolean {
    return error instanceof ApiError && error.status === 400 && error.details.some((d) => d.field === "cutOffDate");
}

@Component({
    selector: "zx-cycle-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CutoffStripComponent,
        CycleCardComponent,
        CycleMovementsComponent,
        CycleProjectedComponent,
        CycleTotalsComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PageHeaderComponent,
        PayLinkComponent,
        PaymentsHistoryComponent,
        RouterLink,
        SkeletonComponent,
        TabsComponent,
    ],
    host: { class: "flex w-full flex-col gap-gutter-lg" },
    template: `
        <a [class]="linkClasses" routerLink="/cortes">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
            {{ texts.back }}
        </a>

        @if (summaryError() !== null) {
            @if (summaryNotFound()) {
                <zx-error-state [error]="summaryError()" [retryable]="false">
                    <a [class]="secondaryClasses" routerLink="/cortes">{{ texts.notFoundBack }}</a>
                </zx-error-state>
            } @else {
                <zx-error-state [error]="summaryError()" [title]="texts.stripError" (retry)="reloadSummary()" />
            }
        } @else if (summary(); as data) {
            <zx-page-header [title]="data.name">
                @if (credit()) {
                    <ng-container ngProjectAs="[zxPageActions]">
                        <div class="flex flex-wrap items-start gap-gutter-sm">
                            @if (canWrite()) {
                                <zx-pay-link
                                    [cardId]="data.accountId"
                                    [cardName]="data.name"
                                    [enabled]="debt() > 0"
                                    [label]="texts.payCard"
                                />
                            }
                            <a
                                [class]="secondaryClasses"
                                [routerLink]="['/tarjetas']"
                                [queryParams]="{ cuenta: data.accountId }"
                            >
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true"
                                    >event_repeat</span
                                >
                                {{ texts.viewInstallments }}
                            </a>
                        </div>
                    </ng-container>
                }
            </zx-page-header>

            @if (!credit()) {
                <zx-empty-state
                    icon="credit_card_off"
                    [title]="texts.notCreditTitle"
                    [message]="texts.notCreditMessage"
                >
                    <a [class]="secondaryClasses" routerLink="/cortes">{{ texts.notFoundBack }}</a>
                </zx-empty-state>
            } @else {
                <zx-cutoff-strip [summary]="data" />

                <zx-tabs
                    idPrefix="cycle-tab"
                    [label]="texts.tabsLabel"
                    [options]="tabOptions"
                    [value]="params().view"
                    (valueChange)="setView($event)"
                />

                <div
                    id="cycle-panel-ciclo"
                    role="tabpanel"
                    aria-labelledby="cycle-tab-ciclo"
                    [hidden]="params().view !== 'ciclo'"
                >
                    @if (params().view === "ciclo") {
                        <div class="zx-content-in flex flex-col gap-gutter-lg">
                            @if (data.cutOffDay === null) {
                                <zx-empty-state
                                    icon="event_busy"
                                    [title]="texts.noCutOffTitle"
                                    [message]="texts.noCutOffMessage"
                                >
                                    @if (canWrite()) {
                                        <a
                                            [class]="primaryClasses"
                                            [routerLink]="['/cuentas', data.accountId, 'editar']"
                                            >{{ texts.configureCutOff }}</a
                                        >
                                    }
                                </zx-empty-state>
                            } @else if (cycleError() !== null) {
                                @if (cycleDateRejected()) {
                                    <zx-empty-state
                                        icon="event_busy"
                                        [title]="texts.cycleUnavailableTitle"
                                        [message]="texts.cycleUnavailableMessage"
                                    >
                                        <button type="button" [class]="primaryClasses" (click)="goToCurrent()">
                                            {{ texts.currentCycle }}
                                        </button>
                                    </zx-empty-state>
                                } @else if (statusOfCycleError() === 404) {
                                    <zx-error-state [error]="cycleError()" [retryable]="false">
                                        <a [class]="secondaryClasses" routerLink="/cortes">{{ texts.notFoundBack }}</a>
                                    </zx-error-state>
                                } @else if (statusOfCycleError() === 409) {
                                    <zx-error-state
                                        icon="error"
                                        [title]="texts.cycleErrorTitle"
                                        [message]="texts.cycleTooLarge"
                                        [retryable]="false"
                                    />
                                } @else {
                                    <zx-error-state
                                        [error]="cycleError()"
                                        [title]="texts.cycleErrorTitle"
                                        (retry)="reloadCycle()"
                                    />
                                }
                            } @else if (cycle(); as view) {
                                <div
                                    class="flex flex-col gap-gutter-lg transition-opacity duration-base"
                                    [class.opacity-60]="cycleLoading()"
                                    [attr.aria-busy]="cycleLoading() ? 'true' : null"
                                >
                                    <zx-cycle-card [view]="view" (navigate)="navigateCycle($event)" />
                                    <zx-cycle-totals
                                        [totals]="view.totals"
                                        [accountId]="view.accountId"
                                        [status]="view.cycle.status"
                                    />
                                    @if (view.data.length === 0 && view.projected.length === 0) {
                                        <zx-empty-state
                                            icon="receipt_long"
                                            [title]="texts.cycleEmptyTitle"
                                            [message]="texts.cycleEmptyMessage"
                                        />
                                    }
                                    <zx-cycle-projected [items]="view.projected" />
                                    <zx-cycle-movements
                                        [data]="view.data"
                                        [accountId]="view.accountId"
                                        [page]="view.page"
                                        [totalPages]="view.totalPages"
                                        [total]="view.total"
                                        [busy]="cycleLoading()"
                                        [contentKey]="view.cycle.cutOffDate + ':' + view.page"
                                        (pageChange)="goToPage($event, 'movements')"
                                    />
                                </div>
                            } @else {
                                <zx-skeleton kind="card" [rows]="5" />
                            }
                        </div>
                    }
                </div>

                <div
                    id="cycle-panel-pagos"
                    role="tabpanel"
                    aria-labelledby="cycle-tab-pagos"
                    [hidden]="params().view !== 'pagos'"
                >
                    @if (params().view === "pagos") {
                        <div class="zx-content-in flex flex-col gap-gutter-lg">
                            @if (paymentsError() !== null) {
                                @if (statusOfPaymentsError() === 404) {
                                    <zx-error-state [error]="paymentsError()" [retryable]="false">
                                        <a [class]="secondaryClasses" routerLink="/cortes">{{ texts.notFoundBack }}</a>
                                    </zx-error-state>
                                } @else {
                                    <zx-error-state [error]="paymentsError()" (retry)="reloadPayments()" />
                                }
                            } @else if (payments(); as history) {
                                <zx-payments-history
                                    [payments]="history"
                                    [names]="accountNames()"
                                    [cardId]="data.accountId"
                                    [cardName]="data.name"
                                    [canWrite]="canWrite()"
                                    [hasDebt]="debt() > 0"
                                    [busy]="paymentsLoading()"
                                    [contentKey]="'' + history.page"
                                    (pageChange)="goToPage($event, 'payments')"
                                />
                            } @else {
                                <zx-skeleton kind="list" [rows]="4" />
                            }
                        </div>
                    }
                </div>
            }
        } @else {
            <zx-skeleton kind="card" [rows]="4" />
        }
    `,
})
export class CyclePageComponent {
    private readonly api = inject(CutoffsApi);
    private readonly accountsApi = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly cardRef = viewChild(CycleCardComponent);
    private readonly movementsRef = viewChild(CycleMovementsComponent);
    private readonly historyRef = viewChild(PaymentsHistoryComponent);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly routeParams = toSignal(this.route.paramMap, { requireSync: true });
    private summaryAttempt = 0;
    private cycleAttempt = 0;
    private paymentsAttempt = 0;
    private focusOnArrival: Focus = null;
    private shownCard = "";

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly tabOptions = TAB_OPTIONS;
    protected readonly linkClasses = LINK;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly summary = signal<AccountSummary | null>(null);
    protected readonly summaryError = signal<unknown>(null);
    protected readonly cycle = signal<StatementCycleView | null>(null);
    protected readonly cycleError = signal<unknown>(null);
    protected readonly cycleLoading = signal(false);
    protected readonly payments = signal<CardPaymentPage | null>(null);
    protected readonly paymentsError = signal<unknown>(null);
    protected readonly paymentsLoading = signal(false);
    protected readonly accounts = signal<readonly Account[] | null>(null);
    private readonly summaryReloads = signal(0);
    private readonly cycleReloads = signal(0);
    private readonly paymentsReloads = signal(0);

    protected readonly cardId = computed(() => this.routeParams().get("id") ?? "");
    protected readonly params = computed(() => parseCycleParams(this.query()));
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly credit = computed(() => {
        const data = this.summary();
        return data !== null && isCredit(data.type);
    });
    protected readonly debt = computed(() => chargedDebt(this.summary()?.balanceInCents ?? 0));
    protected readonly summaryNotFound = computed(() => statusOf(this.summaryError()) === 404);
    protected readonly statusOfCycleError = computed(() => statusOf(this.cycleError()));
    protected readonly statusOfPaymentsError = computed(() => statusOf(this.paymentsError()));
    protected readonly cycleDateRejected = computed(() => isCycleDateError(this.cycleError()));
    protected readonly accountNames = computed(
        () => new Map((this.accounts() ?? []).map((account) => [account.id, account.name])),
    );
    private readonly cycleEnabled = computed(() => this.credit() && this.summary()?.cutOffDay !== null);

    constructor() {
        effect(() => {
            const id = this.cardId();
            this.summaryReloads();
            untracked(() => void this.loadSummary(id));
        });
        effect(() => {
            const id = this.cardId();
            const { view, cutOff, page } = this.params();
            const enabled = this.cycleEnabled();
            this.cycleReloads();
            if (enabled && view === "ciclo") {
                untracked(() => void this.loadCycle(id, cutOff, page));
            }
        });
        effect(() => {
            const id = this.cardId();
            const { view, page } = this.params();
            const enabled = this.credit();
            this.paymentsReloads();
            if (enabled && view === "pagos") {
                untracked(() => void this.loadPayments(id, page));
            }
        });
    }

    protected setView(view: string): void {
        if (view === this.params().view) {
            return;
        }
        void this.navigate({ view: view as CycleView, cutOff: this.params().cutOff, page: 1 });
    }

    protected navigateCycle(cutOffDate: string | null): void {
        this.focusOnArrival = "title";
        void this.navigate({ ...this.params(), cutOff: cutOffDate ?? "", page: 1 });
    }

    protected goToCurrent(): void {
        this.navigateCycle(null);
    }

    protected goToPage(page: number, focus: "movements" | "payments"): void {
        if (this.cycleLoading() || this.paymentsLoading()) {
            return;
        }
        this.focusOnArrival = focus;
        void this.navigate({ ...this.params(), page });
    }

    protected reloadSummary(): void {
        this.summaryError.set(null);
        this.summary.set(null);
        this.summaryReloads.update((value) => value + 1);
    }

    protected reloadCycle(): void {
        this.cycleError.set(null);
        this.cycle.set(null);
        this.cycleReloads.update((value) => value + 1);
    }

    protected reloadPayments(): void {
        this.paymentsError.set(null);
        this.payments.set(null);
        this.paymentsReloads.update((value) => value + 1);
    }

    private navigate(params: CycleParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeCycleParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }

    private async loadSummary(id: string): Promise<void> {
        const current = ++this.summaryAttempt;
        if (id !== this.shownCard) {
            this.shownCard = id;
            this.cycle.set(null);
            this.cycleError.set(null);
            this.payments.set(null);
            this.paymentsError.set(null);
        }
        this.summary.set(null);
        this.summaryError.set(null);
        try {
            const data = await firstValueFrom(this.accountsApi.summary(id));
            if (current === this.summaryAttempt) {
                this.summary.set(data);
            }
        } catch (error) {
            if (current === this.summaryAttempt) {
                this.summaryError.set(error);
            }
        }
    }

    private async loadCycle(id: string, cutOff: string, page: number): Promise<void> {
        const current = ++this.cycleAttempt;
        this.cycleLoading.set(true);
        this.cycleError.set(null);
        try {
            const data = await firstValueFrom(this.api.cycle(id, { cutOffDate: cutOff, page, limit: PAGE_SIZE }));
            if (current !== this.cycleAttempt) {
                return;
            }
            const target = clampPage(page, data.totalPages);
            if (target !== page) {
                await this.navigate({ ...this.params(), page: target }, true);
                return;
            }
            this.cycle.set(data);
            this.cycleLoading.set(false);
            this.arrive();
        } catch (error) {
            if (current === this.cycleAttempt) {
                this.cycle.set(null);
                this.cycleError.set(error);
                this.cycleLoading.set(false);
                this.focusOnArrival = null;
            }
        }
    }

    private async loadPayments(id: string, page: number): Promise<void> {
        const current = ++this.paymentsAttempt;
        this.paymentsLoading.set(true);
        this.paymentsError.set(null);
        const names = this.accounts() === null ? this.loadAccounts() : Promise.resolve();
        try {
            const data = await firstValueFrom(this.api.payments(id, { page, limit: PAGE_SIZE }));
            await names;
            if (current !== this.paymentsAttempt) {
                return;
            }
            const target = clampPage(page, data.totalPages);
            if (target !== page) {
                await this.navigate({ ...this.params(), page: target }, true);
                return;
            }
            this.payments.set(data);
            this.paymentsLoading.set(false);
            this.arrive();
        } catch (error) {
            if (current === this.paymentsAttempt) {
                this.payments.set(null);
                this.paymentsError.set(error);
                this.paymentsLoading.set(false);
                this.focusOnArrival = null;
            }
        }
    }

    private async loadAccounts(): Promise<void> {
        try {
            this.accounts.set(await firstValueFrom(this.accountsApi.list()));
        } catch {
            this.accounts.set([]);
        }
    }

    private arrive(): void {
        const target = this.focusOnArrival;
        this.focusOnArrival = null;
        if (target === null) {
            return;
        }
        if (target === "title") {
            this.cardRef()?.focusTitle();
        } else if (target === "movements") {
            this.movementsRef()?.focusHeading();
        } else {
            this.historyRef()?.focusHeading();
        }
    }
}
