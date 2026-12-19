import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    AlertComponent,
    BadgeComponent,
    buttonClasses,
    CardDirective,
    DatePipe,
    ErrorStateComponent,
    formatMoney,
    MoneyPipe,
    NOW,
    PageHeaderComponent,
    ProgressBarComponent,
    SkeletonComponent,
    TIME_ZONE,
    todayCivil,
    ValueFlashDirective,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import type { AccountSummary } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { InstallmentActionsComponent } from "./installment-actions.component";
import { InstallmentCalendarComponent } from "./installment-calendar.component";
import {
    coveredCount,
    coveredPercent,
    cycleChargeConflict,
    statusMeta,
    type InstallmentPurchase,
} from "./installment-model";
import { InstallmentsApi } from "./installments-api.service";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-installment-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BadgeComponent,
        CardDirective,
        DatePipe,
        ErrorStateComponent,
        InstallmentActionsComponent,
        InstallmentCalendarComponent,
        MoneyPipe,
        PageHeaderComponent,
        ProgressBarComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <a [class]="linkClasses" [routerLink]="backPath()" [queryParams]="backQuery()">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
            {{ texts.backToList }}
        </a>

        @if (error() !== null) {
            @if (notFound()) {
                <zx-error-state [error]="error()" [retryable]="false">
                    <a [class]="secondaryClasses" routerLink="/tarjetas">{{ texts.backToList }}</a>
                </zx-error-state>
            } @else {
                <zx-error-state [error]="error()" (retry)="load()" />
            }
        } @else if (purchase(); as data) {
            <div class="zx-item-in flex flex-col gap-gutter-sm">
                <zx-badge [tone]="status().tone" [icon]="status().icon">{{ status().label }}</zx-badge>
                <zx-page-header [title]="data.description" />
                <a [class]="linkClasses" [routerLink]="['/cuentas', data.accountId]">
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">credit_card</span>
                    {{ cardName() }}
                </a>
            </div>

            <section
                aria-labelledby="purchase-metrics"
                style="--zx-index: 1"
                class="zx-item-in grid grid-cols-1 items-stretch gap-gutter-md sm:grid-cols-2 xl:grid-cols-4"
            >
                <h2 id="purchase-metrics" class="sr-only">{{ texts.metricsRegion }}</h2>
                <article zxCard class="flex h-full flex-col gap-gutter-sm">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.monthly }}</span>
                    <p class="font-headline text-headline-md tabular-nums text-on-surface">
                        {{ data.monthlyPaymentInCents | zxMoney }}
                    </p>
                </article>
                <article zxCard class="flex h-full flex-col gap-gutter-sm">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.remainingDebt }}</span>
                    <p
                        class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                        [zxValueFlash]="data.remainingDebtInCents"
                        [zxValueFlashKey]="data.id + ':remaining'"
                    >
                        {{ data.remainingDebtInCents | zxMoney }}
                    </p>
                </article>
                <article zxCard class="flex h-full flex-col gap-gutter-sm">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.purchaseTotal }}</span>
                    <p class="font-headline text-headline-md tabular-nums text-on-surface">
                        {{ data.totalAmountInCents | zxMoney }}
                    </p>
                </article>
                <article zxCard class="flex h-full flex-col gap-gutter-sm">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.installmentsMetric }}</span>
                    <p
                        class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                        [zxValueFlash]="covered()"
                        [zxValueFlashKey]="data.id + ':covered'"
                    >
                        {{ texts.covered(covered(), data.totalInstallments) }}
                    </p>
                    <span class="text-body-md text-on-surface-variant">{{
                        texts.chargedAdvanced(data.paidInstallments, data.advancedInstallments)
                    }}</span>
                </article>
            </section>

            <section zxCard style="--zx-index: 2" class="zx-item-in flex flex-col gap-gutter-md">
                <zx-progress-bar
                    variant="installments"
                    [label]="texts.progressLabel(data.description)"
                    [value]="percent()"
                    [valueText]="texts.progressText(covered(), data.totalInstallments)"
                />
                @if (data.partialPaidInCents > 0) {
                    <p class="text-body-md text-on-surface-variant">
                        {{ texts.partialNote(partial()) }}
                    </p>
                }
                @if (data.active) {
                    @if (data.nextChargeDate; as date) {
                        <p class="text-body-md text-on-surface">
                            <span class="font-label text-label-lg">{{ texts.nextChargeTitle }}:</span>
                            {{ date | zxDate: "short" }} · {{ nextAmount() }}
                        </p>
                    }
                    <zx-installment-actions
                        [purchase]="data"
                        [cardName]="cardName()"
                        [cycleConflict]="cycleConflict()"
                        [canWrite]="canWrite()"
                        (changed)="onChanged($event)"
                        (gone)="onGone()"
                    />
                    @if (canWrite()) {
                        <a
                            [class]="secondaryClasses"
                            class="w-fit"
                            routerLink="/personas/deudas/nueva"
                            [queryParams]="{ origen: 'compra', compra: data.id }"
                            data-testid="register-debt"
                            >{{ texts.registerDebt }}</a
                        >
                    }
                } @else {
                    <p class="zx-content-in text-body-md text-on-surface-variant">
                        {{ data.status === "SETTLED" ? texts.settledNote : texts.cancelledNote }}
                    </p>
                }
            </section>

            @if (summaryFailed()) {
                <zx-alert variant="warning">{{ texts.summaryFailed }}</zx-alert>
            }

            <zx-installment-calendar
                style="--zx-index: 3"
                class="zx-item-in"
                [purchase]="data"
                [cutOffDay]="summary()?.cutOffDay ?? null"
            />

            <a [class]="linkClasses" [routerLink]="['/cuentas', data.accountId]">
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">receipt_long</span>
                {{ texts.viewMovements }}
            </a>
        } @else {
            <zx-skeleton kind="card" [rows]="4" />
        }
    `,
})
export class InstallmentDetailPageComponent {
    private readonly installments = inject(InstallmentsApi);
    private readonly accounts = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
    private attempt = 0;
    private summaryAttempt = 0;

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly linkClasses = LINK;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly purchase = signal<InstallmentPurchase | null>(null);
    protected readonly summary = signal<AccountSummary | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly summaryFailed = signal(false);

    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly notFound = computed(() => {
        const error = this.error();
        return error instanceof ApiError && error.status === 404;
    });
    protected readonly status = computed(() => statusMeta(this.purchase()?.status ?? "ACTIVE"));
    protected readonly cardName = computed(() => this.summary()?.name ?? INSTALLMENT_TEXTS.cardFallback);
    protected readonly covered = computed(() => {
        const data = this.purchase();
        return data === null ? 0 : coveredCount(data);
    });
    protected readonly percent = computed(() => {
        const data = this.purchase();
        return data === null ? 0 : coveredPercent(data);
    });
    protected readonly partial = computed(() => formatMoney(this.purchase()?.partialPaidInCents ?? 0));
    protected readonly nextAmount = computed(() => formatMoney(this.purchase()?.nextChargeAmountInCents ?? 0));
    protected readonly cycleConflict = computed(() => {
        const data = this.purchase();
        return data === null
            ? null
            : cycleChargeConflict(data, {
                  cutOffDay: this.summary()?.cutOffDay,
                  today: todayCivil(this.now(), this.timeZone),
              });
    });
    protected readonly backPath = computed(() => ["/tarjetas"]);
    protected readonly backQuery = computed(() => {
        const accountId = this.purchase()?.accountId;
        return accountId === undefined ? {} : { cuenta: accountId };
    });

    constructor() {
        effect(() => {
            const id = this.params().get("id") ?? "";
            untracked(() => void this.load(id));
        });
    }

    protected async load(id = this.params().get("id") ?? ""): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        this.purchase.set(null);
        this.summary.set(null);
        this.summaryFailed.set(false);
        try {
            const data = await firstValueFrom(this.installments.get(id));
            if (current !== this.attempt) {
                return;
            }
            this.purchase.set(data);
            await this.loadSummary(data.accountId);
        } catch (error) {
            if (current === this.attempt) {
                this.error.set(error);
            }
        }
    }

    protected onChanged(updated: InstallmentPurchase): void {
        this.purchase.set(updated);
        void this.loadSummary(updated.accountId);
    }

    protected onGone(): void {
        void this.router.navigate(["/tarjetas"], { replaceUrl: true });
    }

    private async loadSummary(accountId: string): Promise<void> {
        const current = ++this.summaryAttempt;
        try {
            const data = await firstValueFrom(this.accounts.summary(accountId));
            if (current === this.summaryAttempt) {
                this.summary.set(data);
                this.summaryFailed.set(false);
            }
        } catch {
            if (current === this.summaryAttempt && this.summary() === null) {
                this.summaryFailed.set(true);
            }
        }
    }
}
