import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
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
import { DashboardCardsComponent } from "./dashboard-cards.component";
import { DashboardMonthTotalComponent } from "./dashboard-month-total.component";
import { buildAlerts, formatClock, isEmptyBoard, parseDays, type WindowDays } from "./dashboard-model";
import { DashboardPeopleComponent } from "./dashboard-people.component";
import { DashboardRecentComponent } from "./dashboard-recent.component";
import { DashboardSkeletonComponent } from "./dashboard-skeleton.component";
import { DashboardStore } from "./dashboard-store.service";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { DashboardUpcomingComponent } from "./dashboard-upcoming.component";

@Component({
    selector: "zx-dashboard-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        DashboardAccountsComponent,
        DashboardAlertsComponent,
        DashboardCardsComponent,
        DashboardMonthTotalComponent,
        DashboardPeopleComponent,
        DashboardRecentComponent,
        DashboardSkeletonComponent,
        DashboardUpcomingComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PageHeaderComponent,
        RouterLink,
    ],
    providers: [DashboardStore],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="subtitle()">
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

        <p class="font-label text-label-md text-on-surface-variant" aria-live="polite" data-testid="updated">
            @if (updated(); as time) {
                {{ texts.updatedAt(time) }}
            }
        </p>

        @if (store.status() === "error") {
            <zx-error-state [error]="store.error()" (retry)="refresh()" />
        } @else if (store.summary(); as data) {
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
                    class="zx-content-in grid grid-cols-1 items-start gap-gutter-lg transition-opacity duration-base lg:grid-cols-12"
                    [class.opacity-60]="store.status() === 'refreshing'"
                    [attr.aria-busy]="store.status() === 'refreshing' ? 'true' : null"
                    role="region"
                    [attr.aria-label]="texts.boardRegion"
                >
                    @if (hasAlerts()) {
                        <zx-dashboard-alerts
                            class="zx-item-in lg:col-span-12"
                            style="--zx-index: 0"
                            [summary]="data"
                            [canWrite]="canWrite()"
                        />
                    }
                    <zx-dashboard-accounts
                        class="zx-item-in lg:col-span-12"
                        style="--zx-index: 1"
                        [accounts]="data.accounts"
                        [canWrite]="canWrite()"
                    />
                    <zx-dashboard-month-total class="zx-item-in lg:col-span-5" style="--zx-index: 2" [summary]="data" />
                    <zx-dashboard-cards
                        class="zx-item-in lg:col-span-7"
                        style="--zx-index: 3"
                        [cards]="data.owes.cards"
                        [canWrite]="canWrite()"
                    />
                    <zx-dashboard-people
                        class="zx-item-in lg:col-span-6"
                        style="--zx-index: 4"
                        direction="owes"
                        [summary]="data"
                    />
                    <zx-dashboard-people
                        class="zx-item-in lg:col-span-6"
                        style="--zx-index: 5"
                        direction="owed"
                        [summary]="data"
                    />
                    <zx-dashboard-upcoming
                        class="zx-item-in lg:col-span-6"
                        style="--zx-index: 6"
                        [summary]="data"
                        [days]="days()"
                        [canWrite]="canWrite()"
                        (daysChanged)="changeDays($event)"
                    />
                    <zx-dashboard-recent
                        class="zx-item-in lg:col-span-6"
                        style="--zx-index: 6"
                        [movements]="data.recentMovements"
                        [totals]="data.monthMovements"
                        [canWrite]="canWrite()"
                    />
                </div>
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

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly retryLabel = SHARED_TEXTS.retry;
    protected readonly origin = originParams("inicio");
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly days = computed(() => parseDays(this.params().get("dias")));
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
    protected readonly isEmpty = computed(() => {
        const summary = this.store.summary();
        return summary !== null && isEmptyBoard(summary);
    });
    protected readonly hasAlerts = computed(() => {
        const summary = this.store.summary();
        return summary !== null && buildAlerts(summary, this.canWrite()).shown.length > 0;
    });

    constructor() {
        effect(() => {
            const days = this.days();
            untracked(() => {
                this.store.load(days);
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
