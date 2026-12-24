import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    Injector,
    afterNextRender,
    computed,
    effect,
    inject,
    untracked,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NgTemplateOutlet } from "@angular/common";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { VerifyBannerComponent } from "@app/shared/account/verify-banner.component";
import {
    AlertComponent,
    ERROR_STATE_TEXTS,
    formatDate,
    HeaderRefresh,
    modalLink,
    NOW,
    onModalOutcome,
    PageHeaderComponent,
    SHARED_TEXTS,
    TIME_ZONE,
} from "@app/shared";
import { AgendaCutoffs } from "./agenda-cutoffs.service";
import { cutoffTargets } from "./agenda-model";
import { DashboardAccountsComponent } from "./dashboard-accounts.component";
import { DashboardAgendaComponent } from "./dashboard-agenda.component";
import { DashboardBalanceComponent } from "./dashboard-balance.component";
import { DashboardMonthTotalComponent } from "./dashboard-month-total.component";
import { formatClock, isEmptyBoard, parseDays, type WindowDays } from "./dashboard-model";
import { requestDays, windowedSummary } from "./owes-month";
import { DashboardPeopleComponent } from "./dashboard-people.component";
import { DashboardRecentComponent } from "./dashboard-recent.component";
import { DashboardSkeletonComponent } from "./dashboard-skeleton.component";
import { DashboardStateCardComponent } from "./dashboard-state-card.component";
import { DashboardStore } from "./dashboard-store.service";
import { PILL_STATE_FILLED, PILL_STATE_OUTLINED } from "./dashboard-styles";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-dashboard-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        DashboardAccountsComponent,
        DashboardAgendaComponent,
        DashboardBalanceComponent,
        DashboardMonthTotalComponent,
        DashboardPeopleComponent,
        DashboardRecentComponent,
        DashboardSkeletonComponent,
        DashboardStateCardComponent,
        NgTemplateOutlet,
        PageHeaderComponent,
        RouterLink,
        VerifyBannerComponent,
    ],
    providers: [DashboardStore, AgendaCutoffs],
    host: { class: "mx-auto flex w-full max-w-6xl flex-col gap-gutter-lg md:gap-7" },
    template: `
        <zx-verify-banner />
        @if (board(); as board) {
            @let data = board.view;
            @if (store.refreshError() !== null) {
                <zx-alert variant="warning">
                    {{ texts.refreshFailed }}
                    <button type="button" class="ml-gutter-sm underline" (click)="refresh()">{{ retryLabel }}</button>
                </zx-alert>
            }
            @if (isEmpty()) {
                <ng-container [ngTemplateOutlet]="header" />
                <zx-dashboard-state-card
                    icon="account_balance_wallet"
                    headingId="dash-empty-title"
                    [title]="texts.welcomeTitle"
                    [message]="canWrite() ? texts.welcomeMessage : texts.welcomeReaderMessage"
                >
                    @if (canWrite()) {
                        <a
                            [class]="primaryClasses"
                            [routerLink]="newAccountLink"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            >{{ texts.createAccount }}</a
                        >
                    }
                </zx-dashboard-state-card>
            } @else {
                <div
                    class="zx-content-in flex flex-col gap-gutter-lg transition-opacity duration-base md:grid md:gap-7 md:grid-cols-12 md:items-start"
                    [class.opacity-60]="store.status() === 'refreshing'"
                    [attr.aria-busy]="store.status() === 'refreshing' ? 'true' : null"
                    role="region"
                    [attr.aria-label]="texts.boardRegion"
                >
                    <zx-dashboard-balance
                        class="zx-item-in order-1 md:order-none md:col-span-12"
                        style="--zx-index: 0"
                        [accounts]="data.accounts"
                        [month]="data.monthMovements"
                        [dueInCents]="board.raw.owes.month.totalInCents"
                        [date]="subtitle()"
                        [updated]="updated()"
                        [userName]="userName()"
                    />
                    <div class="contents md:col-span-7 md:flex md:flex-col md:gap-7">
                        <zx-dashboard-agenda
                            class="zx-item-in order-3"
                            style="--zx-index: 2"
                            [summary]="data"
                            [days]="days()"
                            [canWrite]="canWrite()"
                            [amounts]="cutoffs.amounts()"
                            (daysChanged)="changeDays($event)"
                        />
                        <zx-dashboard-recent
                            class="zx-item-in order-4"
                            style="--zx-index: 3"
                            [movements]="data.recentMovements"
                            [today]="data.today"
                            [canWrite]="canWrite()"
                        />
                        <zx-dashboard-people class="zx-item-in order-6" style="--zx-index: 5" [summary]="data" />
                    </div>
                    <div class="contents md:col-span-5 md:flex md:flex-col md:gap-7">
                        <zx-dashboard-month-total
                            class="zx-item-in order-2"
                            style="--zx-index: 1"
                            [summary]="board.raw"
                        />
                        <zx-dashboard-accounts
                            class="zx-item-in order-5"
                            style="--zx-index: 4"
                            [accounts]="data.accounts"
                            [cards]="data.owes.cards"
                            [today]="data.today"
                            [canWrite]="canWrite()"
                        />
                    </div>
                </div>
            }
        } @else if (store.status() === "error") {
            <ng-container [ngTemplateOutlet]="header" />
            <zx-dashboard-state-card
                tone="error"
                headingId="dash-error-title"
                [icon]="errorState().icon"
                [title]="errorState().title"
                [message]="errorState().message"
            >
                <button type="button" [class]="primaryClasses" (click)="refresh()" data-testid="error-retry">
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">refresh</span>
                    {{ retryLabel }}
                </button>
            </zx-dashboard-state-card>
        } @else {
            <h1 class="sr-only">{{ title() }}</h1>
            <zx-dashboard-skeleton />
        }

        <ng-template #header>
            <zx-page-header [title]="title()" [subtitle]="subtitle()">
                <span zxPageMeta aria-live="polite" data-testid="updated">
                    @if (updated(); as time) {
                        · {{ texts.updatedAt(time) }}
                    }
                </span>
                @if (showActions()) {
                    <div zxPageActions class="flex flex-wrap items-center gap-gutter-sm">
                        <button
                            type="button"
                            [class]="secondaryClasses"
                            [attr.aria-busy]="busy() ? 'true' : null"
                            (click)="refresh()"
                            data-testid="body-refresh"
                        >
                            <span
                                class="material-symbols-outlined text-title-md"
                                [class]="busy() ? 'animate-spin motion-reduce:animate-none' : ''"
                                aria-hidden="true"
                                >refresh</span
                            >
                            {{ busy() ? texts.refreshing : texts.refreshBody }}
                        </button>
                        @if (canWrite()) {
                            <a
                                [class]="primaryClasses"
                                [routerLink]="registerLink"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                data-testid="register-movement"
                            >
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                                {{ texts.registerMovement }}
                            </a>
                        }
                    </div>
                }
            </zx-page-header>
        </ng-template>
    `,
})
export class DashboardPageComponent {
    protected readonly store = inject(DashboardStore);
    protected readonly cutoffs = inject(AgendaCutoffs);
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly injector = inject(Injector);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly retryLabel = SHARED_TEXTS.retry;
    protected readonly registerLink = modalLink("movimiento", "nuevo");
    protected readonly newAccountLink = modalLink("cuenta", "nueva");
    protected readonly primaryClasses = PILL_STATE_FILLED;
    protected readonly secondaryClasses = PILL_STATE_OUTLINED;
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly days = computed(() => parseDays(this.params().get("dias")));
    private readonly requested = computed(() => requestDays(this.days()));
    protected readonly busy = computed(() => this.store.status() === "loading" || this.store.status() === "refreshing");
    protected readonly userName = computed(() => this.auth.user()?.name ?? "");
    protected readonly title = computed(() => DASHBOARD_TEXTS.greeting(this.userName()));
    protected readonly subtitle = computed(() => {
        const now = this.now();
        return formatDate(now, { now, timeZone: this.timeZone }, "long").replace(",", "");
    });
    protected readonly updated = computed(() => {
        const summary = this.store.summary();
        return summary ? formatClock(summary.generatedAt, this.timeZone) : null;
    });
    // El almacén pide al menos 30 días para cubrir el mes; los bloques que dependen de la ventana elegida ven solo lo que cae en ella.
    protected readonly board = computed(() => {
        const raw = this.store.summary();
        return raw === null ? null : { raw, view: windowedSummary(raw, this.days()) };
    });
    protected readonly isEmpty = computed(() => {
        const board = this.board();
        return board !== null && isEmptyBoard(board.view);
    });
    protected readonly showActions = computed(() => this.isEmpty() || this.store.status() === "error");
    protected readonly errorState = computed(() => {
        const error = this.store.error();
        const preset =
            (error instanceof ApiError ? ERROR_STATE_TEXTS[error.code] : undefined) ?? ERROR_STATE_TEXTS.default;
        return { icon: preset.icon, title: preset.title, message: describeApiError(error) };
    });
    private readonly cutoffRequest = computed(
        () => {
            const board = this.board();
            return {
                ids: board === null || this.isEmpty() ? [] : cutoffTargets(board.view, this.days()),
                generatedAt: board?.raw.generatedAt ?? null,
            };
        },
        {
            equal: (a, b) => a.generatedAt === b.generatedAt && a.ids.join() === b.ids.join(),
        },
    );

    constructor() {
        const disconnect = inject(HeaderRefresh).connect({
            run: () => {
                this.refresh();
            },
            busy: this.busy,
            label: computed(() => (this.busy() ? DASHBOARD_TEXTS.refreshing : DASHBOARD_TEXTS.refresh)),
        });
        inject(DestroyRef).onDestroy(disconnect);
        onModalOutcome(
            [
                "account-saved",
                "account-removed",
                "card-paid",
                "movement-saved",
                "movement-removed",
                "recurring-saved",
                "recurring-removed",
                "recurring-confirmed",
                "group-saved",
                "expense-saved",
                "settlement-saved",
                "household-debt-saved",
                "personal-debt-saved",
            ],
            () => {
                this.store.load(this.days());
            },
        );
        effect(() => {
            this.requested();
            untracked(() => {
                this.store.load(this.days());
            });
        });
        // Los importes de los cortes se piden cuando el tablero ya está pintado y se repiten con cada respuesta nueva del tablero.
        effect(() => {
            const { ids } = this.cutoffRequest();
            untracked(() => {
                afterNextRender(
                    () => {
                        this.cutoffs.load(ids);
                    },
                    { injector: this.injector },
                );
            });
        });
    }

    protected refresh(): void {
        if (!this.busy()) {
            this.store.load(this.days());
        }
    }

    protected changeDays(days: WindowDays): void {
        void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { dias: days },
            queryParamsHandling: "merge",
        });
    }
}
