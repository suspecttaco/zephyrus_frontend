import { BreakpointObserver } from "@angular/cdk/layout";
import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { map } from "rxjs";
import { AuthService } from "@app/core/auth";
import {
    AlertComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatDate,
    NOW,
    PageHeaderComponent,
    SHARED_TEXTS,
    TIME_ZONE,
} from "@app/shared";
import { originParams } from "../movements/return-target";
import { DashboardAccountsComponent } from "./dashboard-accounts.component";
import { DashboardAlertsComponent } from "./dashboard-alerts.component";
import { DashboardBalanceComponent } from "./dashboard-balance.component";
import { DashboardMonthTotalComponent } from "./dashboard-month-total.component";
import { buildAlerts, formatClock, isEmptyBoard, parseDays, type WindowDays } from "./dashboard-model";
import { requestDays, windowedSummary } from "./owes-month";
import { DashboardPeopleComponent } from "./dashboard-people.component";
import { DashboardRecentComponent } from "./dashboard-recent.component";
import { DashboardSkeletonComponent } from "./dashboard-skeleton.component";
import { DashboardStore } from "./dashboard-store.service";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { DashboardUpcomingComponent } from "./dashboard-upcoming.component";

const THREE_COLUMNS = "(min-width: 1536px)";

@Component({
    selector: "zx-dashboard-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        DashboardAccountsComponent,
        DashboardAlertsComponent,
        DashboardBalanceComponent,
        DashboardMonthTotalComponent,
        DashboardPeopleComponent,
        DashboardRecentComponent,
        DashboardSkeletonComponent,
        DashboardUpcomingComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        NgTemplateOutlet,
        PageHeaderComponent,
        RouterLink,
    ],
    providers: [DashboardStore],
    host: { class: "flex flex-col gap-gutter-md" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="subtitle()">
            <span zxPageMeta aria-live="polite" data-testid="updated">
                @if (updated(); as time) {
                    · {{ texts.updatedAt(time) }}
                }
            </span>
            <button
                zxPageActions
                type="button"
                [class]="secondaryClasses"
                [attr.aria-disabled]="busy() ? 'true' : null"
                [attr.aria-busy]="busy() ? 'true' : null"
                (click)="refresh()"
            >
                <span
                    class="material-symbols-outlined text-title-md"
                    [class]="busy() ? 'animate-spin motion-reduce:animate-none' : ''"
                    aria-hidden="true"
                    >refresh</span
                >
                {{ busy() ? texts.refreshing : texts.refresh }}
            </button>
            @if (canWrite()) {
                <a
                    zxPageActions
                    [class]="primaryClasses"
                    routerLink="/movimientos/nuevo"
                    [queryParams]="origin"
                    data-testid="register-movement"
                >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                    {{ texts.registerMovement }}
                </a>
            }
        </zx-page-header>

        @if (store.status() === "error") {
            <zx-error-state [error]="store.error()" (retry)="refresh()" />
        } @else if (board(); as board) {
            @let data = board.view;
            @if (store.refreshError() !== null) {
                <zx-alert variant="warning">
                    {{ texts.refreshFailed }}
                    <button type="button" class="ml-gutter-sm underline" (click)="refresh()">{{ retryLabel }}</button>
                </zx-alert>
            }
            @if (isEmpty()) {
                <zx-empty-state
                    class="w-full"
                    icon="dashboard"
                    [title]="texts.welcomeTitle"
                    [message]="canWrite() ? texts.welcomeMessage : texts.welcomeReaderMessage"
                >
                    @if (canWrite()) {
                        <a [class]="primaryClasses" routerLink="/cuentas/nueva">{{ texts.createAccount }}</a>
                    }
                </zx-empty-state>
            } @else {
                <div
                    class="zx-content-in flex flex-col gap-gutter-md transition-opacity duration-base md:grid md:grid-cols-12"
                    [class.opacity-60]="store.status() === 'refreshing'"
                    [attr.aria-busy]="store.status() === 'refreshing' ? 'true' : null"
                    role="region"
                    [attr.aria-label]="texts.boardRegion"
                >
                    <zx-dashboard-balance
                        class="zx-item-in order-1 md:col-span-12"
                        [class]="hasAlerts() && !threeColumns() ? 'xl:col-span-7' : ''"
                        style="--zx-index: 0"
                        [accounts]="data.accounts"
                    />
                    @if (threeColumns()) {
                        <div class="contents md:order-3 md:col-span-5 md:flex md:flex-col md:gap-gutter-md">
                            <ng-container [ngTemplateOutlet]="accountsBlock" />
                            <ng-container [ngTemplateOutlet]="owedBlock" />
                        </div>
                        <div class="contents md:order-3 md:col-span-4 md:flex md:flex-col md:gap-gutter-md">
                            <ng-container [ngTemplateOutlet]="monthBlock" />
                            <ng-container [ngTemplateOutlet]="upcomingBlock" />
                        </div>
                        <div class="contents md:order-3 md:col-span-3 md:flex md:flex-col md:gap-gutter-md">
                            <ng-container [ngTemplateOutlet]="alertsBlock" />
                            <ng-container [ngTemplateOutlet]="recentBlock" />
                        </div>
                    } @else {
                        <ng-container [ngTemplateOutlet]="alertsBlock" />
                        <div class="contents md:order-3 md:col-span-7 md:flex md:flex-col md:gap-gutter-md">
                            <ng-container [ngTemplateOutlet]="accountsBlock" />
                            <ng-container [ngTemplateOutlet]="recentBlock" />
                        </div>
                        <div class="contents md:order-3 md:col-span-5 md:flex md:flex-col md:gap-gutter-md">
                            <ng-container [ngTemplateOutlet]="monthBlock" />
                            <ng-container [ngTemplateOutlet]="upcomingBlock" />
                            <ng-container [ngTemplateOutlet]="owedBlock" />
                        </div>
                    }
                </div>

                <ng-template #alertsBlock>
                    @if (hasAlerts()) {
                        <zx-dashboard-alerts
                            class="zx-item-in order-2 md:col-span-12 xl:col-span-5"
                            style="--zx-index: 1"
                            [summary]="data"
                            [canWrite]="canWrite()"
                        />
                    }
                </ng-template>
                <ng-template #accountsBlock>
                    <zx-dashboard-accounts
                        class="zx-item-in order-3"
                        style="--zx-index: 2"
                        [accounts]="data.accounts"
                        [cards]="data.owes.cards"
                        [today]="data.today"
                        [canWrite]="canWrite()"
                    />
                </ng-template>
                <ng-template #monthBlock>
                    <zx-dashboard-month-total class="zx-item-in order-4" style="--zx-index: 3" [summary]="board.raw" />
                </ng-template>
                <ng-template #upcomingBlock>
                    <zx-dashboard-upcoming
                        class="zx-item-in order-5"
                        style="--zx-index: 4"
                        [summary]="data"
                        [days]="days()"
                        [canWrite]="canWrite()"
                        [coveredActions]="coveredActions()"
                        (daysChanged)="changeDays($event)"
                    />
                </ng-template>
                <ng-template #owedBlock>
                    <zx-dashboard-people class="zx-item-in order-6" style="--zx-index: 5" [summary]="data" />
                </ng-template>
                <ng-template #recentBlock>
                    <zx-dashboard-recent
                        class="zx-item-in order-7"
                        style="--zx-index: 6"
                        [movements]="data.recentMovements"
                        [totals]="data.monthMovements"
                        [canWrite]="canWrite()"
                    />
                </ng-template>
            }
        } @else {
            <zx-dashboard-skeleton />
        }
    `,
})
export class DashboardPageComponent {
    protected readonly store = inject(DashboardStore);
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
    protected readonly threeColumns = toSignal(
        inject(BreakpointObserver)
            .observe(THREE_COLUMNS)
            .pipe(map((state) => state.matches)),
        { initialValue: false },
    );

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly retryLabel = SHARED_TEXTS.retry;
    protected readonly origin = originParams("inicio");
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly days = computed(() => parseDays(this.params().get("dias")));
    private readonly requested = computed(() => requestDays(this.days()));
    protected readonly busy = computed(() => this.store.status() === "loading" || this.store.status() === "refreshing");
    protected readonly title = computed(() => DASHBOARD_TEXTS.greeting(this.auth.user()?.name ?? ""));
    protected readonly subtitle = computed(() => {
        const now = this.now();
        return formatDate(now, { now, timeZone: this.timeZone }, "long");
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
    private readonly alerts = computed(() => {
        const board = this.board();
        return board === null
            ? null
            : buildAlerts(board.view, this.canWrite(), (iso) =>
                  formatDate(iso, { now: this.now(), timeZone: this.timeZone }, "day"),
              );
    });
    protected readonly hasAlerts = computed(() => (this.alerts()?.shown.length ?? 0) > 0);
    protected readonly coveredActions = computed(
        () =>
            new Set(
                (this.alerts()?.shown ?? []).flatMap((alert) => (alert.covers === undefined ? [] : [alert.covers])),
            ),
    );

    constructor() {
        effect(() => {
            this.requested();
            untracked(() => {
                this.store.load(this.days());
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
