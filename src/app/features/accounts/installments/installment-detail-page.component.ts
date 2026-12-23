import { Location } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    AlertComponent,
    buttonClasses,
    DatePipe,
    ErrorStateComponent,
    formatMoney,
    modalLink,
    MoneyPipe,
    NOW,
    TIME_ZONE,
    todayCivil,
    ValueFlashDirective,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import type { AccountSummary } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { cycleLegendId, InstallmentActionsComponent } from "./installment-actions.component";
import { InstallmentCalendarComponent } from "./installment-calendar.component";
import { InstallmentDetailSkeletonComponent } from "./installment-detail-skeleton.component";
import {
    coveredCount,
    coveredPercent,
    cycleChargeConflict,
    statusMeta,
    STATUS_PILL_CLASSES,
    type InstallmentPurchase,
} from "./installment-model";
import { InstallmentsApi } from "./installments-api.service";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const BACK = `inline-flex w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant transition-colors duration-state-change hover:text-on-surface ${FOCUS}`;
const CARD_LINK = `inline-flex w-fit items-center gap-gutter-xs rounded font-body text-body-md text-on-surface-variant transition-colors duration-state-change hover:text-on-surface ${FOCUS}`;
const MOVEMENTS = `inline-flex w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface transition-colors duration-state-change hover:text-primary ${FOCUS}`;
const PANEL = "flex flex-col rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl";
const METRIC =
    "flex h-full flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-md";
const DEBT_LINK = `inline-flex min-h-11 items-center justify-center rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container ${FOCUS}`;

@Component({
    selector: "zx-installment-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        DatePipe,
        ErrorStateComponent,
        InstallmentActionsComponent,
        InstallmentCalendarComponent,
        InstallmentDetailSkeletonComponent,
        MoneyPipe,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <div>
            <a [class]="backClasses" [routerLink]="back().path" [queryParams]="back().query" data-testid="back-link">
                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                <span>{{ texts.backToPurchases }}</span>
            </a>
        </div>

        @if (error() !== null) {
            @if (notFound()) {
                <zx-error-state [error]="error()" [retryable]="false">
                    <a [class]="secondaryClasses" routerLink="/movimientos" [queryParams]="{ vista: 'plazos' }">{{
                        texts.backToList
                    }}</a>
                </zx-error-state>
            } @else {
                <zx-error-state [error]="error()" (retry)="load()" />
            }
        } @else if (purchase(); as data) {
            <section [class]="panelClasses + ' zx-item-in gap-gutter-lg'">
                <div class="flex flex-col gap-gutter-xs">
                    <div>
                        <span
                            class="inline-flex items-center gap-gutter-xs rounded-full px-gutter-sm py-gutter-xs font-label text-label-md"
                            [class]="statusClasses()"
                            data-testid="purchase-status"
                        >
                            <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{
                                status().icon
                            }}</span>
                            {{ status().label }}
                        </span>
                    </div>
                    <h1 class="font-headline text-headline-lg text-balance text-on-surface [overflow-wrap:anywhere]">
                        {{ data.description }}
                    </h1>
                    <a [class]="cardLinkClasses" [routerLink]="['/cuentas', data.accountId]">
                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">credit_card</span>
                        <span>{{ cardName() }}</span>
                    </a>
                </div>

                <div
                    role="group"
                    [attr.aria-label]="texts.metricsRegion"
                    class="grid grid-cols-1 items-stretch gap-gutter-md sm:grid-cols-2 lg:grid-cols-4"
                >
                    <div [class]="metricClasses">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.monthly }}</span>
                        <span class="font-mono text-headline-md tabular-nums text-on-surface">{{
                            data.monthlyPaymentInCents | zxMoney
                        }}</span>
                    </div>
                    <div [class]="metricClasses">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.remainingDebt }}</span>
                        <span
                            class="w-fit rounded-sm font-mono text-headline-md tabular-nums text-on-surface"
                            [zxValueFlash]="data.remainingDebtInCents"
                            [zxValueFlashKey]="data.id + ':remaining'"
                            >{{ data.remainingDebtInCents | zxMoney }}</span
                        >
                    </div>
                    <div [class]="metricClasses">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.purchaseTotal }}</span>
                        <span class="font-mono text-headline-md tabular-nums text-on-surface">{{
                            data.totalAmountInCents | zxMoney
                        }}</span>
                    </div>
                    <div [class]="metricClasses">
                        <span class="font-label text-label-md text-on-surface-variant">{{
                            texts.installmentsMetric
                        }}</span>
                        <span
                            class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                            [zxValueFlash]="covered()"
                            [zxValueFlashKey]="data.id + ':covered'"
                            >{{ texts.covered(covered(), data.totalInstallments) }}</span
                        >
                        <span class="font-label text-label-sm tabular-nums text-on-surface-variant">{{
                            texts.chargedAdvanced(data.paidInstallments, data.advancedInstallments)
                        }}</span>
                    </div>
                </div>
            </section>

            <section [class]="panelClasses + ' zx-item-in gap-gutter-md'" style="--zx-index: 1">
                <div
                    class="h-2 w-full overflow-hidden rounded-full bg-surface-container"
                    role="progressbar"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    [attr.aria-valuenow]="percent()"
                    [attr.aria-label]="texts.progressLabel(data.description)"
                    [attr.aria-valuetext]="texts.progressText(covered(), data.totalInstallments)"
                >
                    <div
                        class="zx-bar-fill h-full rounded-full bg-primary transition-[width] duration-state-change motion-reduce:transition-none"
                        [style.width.%]="percent()"
                    ></div>
                </div>
                @if (data.partialPaidInCents > 0) {
                    <p class="font-label text-label-sm text-on-surface-variant">
                        {{ texts.partialNote(partial()) }}
                    </p>
                }
                @if (data.active) {
                    <zx-installment-actions
                        [detail]="true"
                        [purchase]="data"
                        [cardName]="cardName()"
                        [cycleConflict]="cycleConflict()"
                        [canWrite]="canWrite()"
                        (changed)="onChanged($event)"
                        (gone)="onGone()"
                    >
                        @if (data.nextChargeDate; as date) {
                            <p class="font-body text-body-md tabular-nums text-on-surface">
                                <span class="font-label text-label-lg">{{ texts.nextChargeTitle }}:</span>
                                {{ date | zxDate: "short" }} · {{ nextAmount() }}
                            </p>
                            @if (cycleConflict(); as reason) {
                                @for (key of [reason]; track key) {
                                    <p
                                        class="zx-content-in font-label text-label-sm tabular-nums text-on-surface-variant"
                                        [id]="legendId()"
                                        [attr.data-reason]="key"
                                        data-testid="cycle-legend"
                                    >
                                        {{ texts.cycleConflictLegend(key, date | zxDate: "short") }}
                                    </p>
                                }
                            }
                        }
                    </zx-installment-actions>
                    @if (canWrite()) {
                        <div class="flex items-center justify-start border-t border-outline-variant pt-gutter-sm">
                            <a
                                [class]="debtLinkClasses"
                                [routerLink]="debtLink(data.id)"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                data-testid="register-debt"
                                >{{ texts.registerDebt }}</a
                            >
                        </div>
                    }
                } @else {
                    <p class="zx-content-in font-body text-body-md text-on-surface-variant">
                        {{ data.status === "SETTLED" ? texts.settledNote : texts.cancelledNote }}
                    </p>
                }
            </section>

            @if (summaryFailed()) {
                <zx-alert variant="warning">{{ texts.summaryFailed }}</zx-alert>
            }

            <zx-installment-calendar
                style="--zx-index: 2"
                class="zx-item-in"
                [purchase]="data"
                [cutOffDay]="summary()?.cutOffDay ?? null"
            />

            <div>
                <a [class]="movementsClasses" [routerLink]="['/cuentas', data.accountId]">
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">receipt_long</span>
                    <span>{{ texts.viewMovements }}</span>
                </a>
            </div>
        } @else {
            <zx-installment-detail-skeleton />
        }
    `,
})
export class InstallmentDetailPageComponent {
    protected readonly debtLink = (purchaseId: string) =>
        modalLink("deuda-personal", "nueva", { origen: "compra", compra: purchaseId });
    private readonly installments = inject(InstallmentsApi);
    private readonly accounts = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly origin = inject(Location).getState() as { origen?: string; cuenta?: string } | null;
    private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
    private attempt = 0;
    private summaryAttempt = 0;

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly backClasses = BACK;
    protected readonly cardLinkClasses = CARD_LINK;
    protected readonly movementsClasses = MOVEMENTS;
    protected readonly panelClasses = PANEL;
    protected readonly metricClasses = METRIC;
    protected readonly debtLinkClasses = DEBT_LINK;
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
    protected readonly statusClasses = computed(() => STATUS_PILL_CLASSES[this.purchase()?.status ?? "ACTIVE"]);
    protected readonly legendId = computed(() => cycleLegendId(this.purchase()?.id ?? ""));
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
    // Desde la pestaña de plazos de una tarjeta vuelve a esa pestaña; de cualquier otra parte, a la lista de tarjetas.
    protected readonly back = computed(() => {
        const card = this.origin?.origen === "tarjeta" ? this.origin.cuenta : undefined;
        if (card !== undefined) {
            return { path: ["/cuentas", card], query: { vista: "plazos" } };
        }
        return { path: ["/movimientos"], query: { vista: "plazos" } };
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
        void this.router.navigate(["/movimientos"], { queryParams: { vista: "plazos" }, replaceUrl: true });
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
