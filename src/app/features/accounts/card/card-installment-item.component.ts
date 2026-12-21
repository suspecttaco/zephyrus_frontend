import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DatePipe, formatMoney, MoneyPipe, ValueFlashDirective } from "@app/shared";
import { InstallmentActionsComponent } from "../installments/installment-actions.component";
import {
    coveredCount,
    coveredPercent,
    statusMeta,
    type CycleConflict,
    type InstallmentPurchase,
    type PurchaseStatus,
} from "../installments/installment-model";
import { INSTALLMENT_TEXTS } from "../installments/installments-texts";
import { CARD_TEXTS } from "./card-texts";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const STATUS_CLASSES: Record<PurchaseStatus, string> = {
    ACTIVE: "bg-primary/10 text-primary",
    SETTLED: "bg-success-container text-on-success-container",
    CANCELLED: "bg-surface-container text-on-surface-variant",
};

@Component({
    selector: "zx-card-installment-item",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, InstallmentActionsComponent, MoneyPipe, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <article
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface-container-low p-gutter-lg max-md:hidden"
        >
            <div class="flex items-start justify-between gap-gutter-md">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h3 class="font-headline text-title-lg text-on-surface [overflow-wrap:anywhere]">
                        {{ purchase().description }}
                    </h3>
                    <p class="font-body text-body-md text-on-surface-variant tabular-nums">
                        {{ texts.monthsOf(purchase().totalInstallments, monthly()) }} ·
                        {{ texts.covered(covered(), purchase().totalInstallments) }}
                    </p>
                </div>
                <span
                    class="inline-flex shrink-0 items-center gap-gutter-xs rounded-full px-gutter-sm py-gutter-xs font-label text-label-md"
                    [class]="statusClasses()"
                    data-testid="purchase-status"
                >
                    <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{ status().icon }}</span>
                    {{ status().label }}
                </span>
            </div>

            <div class="flex flex-col gap-gutter-xs">
                <span class="font-label text-label-md text-on-surface-variant">{{ texts.remainingDebt }}</span>
                <div class="flex flex-wrap items-baseline gap-gutter-sm">
                    <span
                        class="rounded-sm font-mono text-headline-md text-on-surface tabular-nums"
                        [zxValueFlash]="purchase().remainingDebtInCents"
                        [zxValueFlashKey]="purchase().id + ':remaining'"
                        >{{ purchase().remainingDebtInCents | zxMoney }}</span
                    >
                    <span class="font-mono text-body-md text-on-surface-variant tabular-nums">{{
                        texts.ofTotal(total())
                    }}</span>
                </div>
                <div class="h-2 w-full overflow-hidden rounded-full bg-surface">
                    <div
                        class="zx-bar-fill h-full rounded-full bg-primary transition-[width] duration-state-change motion-reduce:transition-none"
                        [style.width.%]="percent()"
                    ></div>
                </div>
                @if (purchase().active && purchase().nextChargeDate; as date) {
                    <span class="font-label text-label-sm text-on-surface-variant tabular-nums">{{
                        texts.nextCharge(date | zxDate: "medium", nextAmount())
                    }}</span>
                }
            </div>

            <div
                class="flex flex-col justify-between gap-gutter-md border-t border-outline-variant pt-gutter-md sm:flex-row sm:items-center"
            >
                <a
                    class="inline-flex w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-primary underline-offset-2 hover:underline"
                    [class]="focus"
                    [routerLink]="['/tarjetas', purchase().id]"
                    data-testid="purchase-detail"
                    ><span
                        >{{ texts.viewDetail }}<span class="sr-only"> de {{ purchase().description }}</span></span
                    >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span></a
                >
                <zx-installment-actions
                    class="sm:ml-auto"
                    [pill]="true"
                    [purchase]="purchase()"
                    [cardName]="cardName()"
                    [cycleConflict]="cycleConflict()"
                    [canWrite]="canWrite()"
                    (changed)="changed.emit($event)"
                    (gone)="gone.emit()"
                />
            </div>
        </article>

        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:hidden"
        >
            <div class="flex items-center justify-between gap-gutter-sm">
                <div class="min-w-0">
                    <h3 class="font-title text-title-lg text-on-surface [overflow-wrap:anywhere]">
                        {{ purchase().description }}
                    </h3>
                    <span class="font-body text-body-md text-on-surface-variant">{{
                        cardTexts.monthsInterestFree(purchase().totalInstallments, total())
                    }}</span>
                </div>
                <span
                    class="shrink-0 rounded-full bg-primary-container px-gutter-sm py-0.5 font-label text-label-sm text-on-primary-container tabular-nums"
                    >{{ cardTexts.progressOf(covered(), purchase().totalInstallments) }}</span
                >
            </div>
            <div class="h-2 w-full overflow-hidden rounded-full bg-surface-container">
                <div
                    class="zx-bar-fill h-full rounded-full bg-primary transition-[width] duration-state-change motion-reduce:transition-none"
                    [style.width.%]="percent()"
                ></div>
            </div>
            <div class="flex items-center justify-between font-body text-body-md text-on-surface-variant tabular-nums">
                <span>{{ cardTexts.remaining(remaining()) }}</span>
                <span class="whitespace-nowrap font-mono text-on-surface">{{ cardTexts.perMonth(monthly()) }}</span>
            </div>
            <a
                class="inline-flex min-h-11 items-center font-label text-label-lg text-primary underline"
                [class]="focus"
                [routerLink]="['/tarjetas', purchase().id]"
                data-testid="purchase-detail-compact"
                >{{ cardTexts.viewPurchaseDetail }}</a
            >
            <zx-installment-actions
                [pill]="true"
                [purchase]="purchase()"
                [cardName]="cardName()"
                [cycleConflict]="cycleConflict()"
                [canWrite]="canWrite()"
                (changed)="changed.emit($event)"
                (gone)="gone.emit()"
            />
        </section>
    `,
})
export class CardInstallmentItemComponent {
    readonly purchase = input.required<InstallmentPurchase>();
    readonly cardName = input.required<string>();
    readonly cycleConflict = input<CycleConflict | null>(null);
    readonly canWrite = input(false);
    readonly changed = output<InstallmentPurchase>();
    readonly gone = output();

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly cardTexts = CARD_TEXTS;
    protected readonly focus = FOCUS;
    protected readonly status = computed(() => statusMeta(this.purchase().status));
    protected readonly statusClasses = computed(() => STATUS_CLASSES[this.purchase().status]);
    protected readonly covered = computed(() => coveredCount(this.purchase()));
    protected readonly percent = computed(() => coveredPercent(this.purchase()));
    protected readonly monthly = computed(() => formatMoney(this.purchase().monthlyPaymentInCents));
    protected readonly total = computed(() => formatMoney(this.purchase().totalAmountInCents));
    protected readonly remaining = computed(() => formatMoney(this.purchase().remainingDebtInCents));
    protected readonly nextAmount = computed(() => formatMoney(this.purchase().nextChargeAmountInCents));
}
