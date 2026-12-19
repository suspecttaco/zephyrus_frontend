import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    CardDirective,
    DatePipe,
    formatMoney,
    MoneyPipe,
    ProgressBarComponent,
    ValueFlashDirective,
} from "@app/shared";
import { InstallmentActionsComponent } from "./installment-actions.component";
import {
    coveredCount,
    coveredPercent,
    statusMeta,
    type CycleConflict,
    type InstallmentPurchase,
} from "./installment-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";

@Component({
    selector: "zx-installment-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BadgeComponent,
        CardDirective,
        DatePipe,
        InstallmentActionsComponent,
        MoneyPipe,
        ProgressBarComponent,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <article zxCard class="flex flex-col gap-gutter-md">
            <div class="flex flex-wrap items-start justify-between gap-gutter-sm">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h3 class="font-headline text-title-lg text-on-surface break-words">
                        {{ purchase().description }}
                    </h3>
                    <p class="font-label text-label-md text-on-surface-variant">
                        {{ texts.monthsOf(purchase().totalInstallments, monthly()) }} ·
                        {{ texts.covered(covered(), purchase().totalInstallments) }}
                    </p>
                </div>
                <zx-badge [tone]="status().tone" [icon]="status().icon">{{ status().label }}</zx-badge>
            </div>
            <div class="flex flex-col gap-gutter-xs">
                <span class="font-label text-label-md text-on-surface-variant">{{ texts.remainingDebt }}</span>
                <p class="flex flex-wrap items-baseline gap-gutter-sm">
                    <span
                        class="w-fit rounded-sm font-headline text-title-lg tabular-nums text-on-surface"
                        [zxValueFlash]="purchase().remainingDebtInCents"
                        [zxValueFlashKey]="purchase().id + ':remaining'"
                        >{{ purchase().remainingDebtInCents | zxMoney }}</span
                    >
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.ofTotal(total()) }}</span>
                </p>
            </div>
            <div class="flex flex-col gap-gutter-xs">
                <zx-progress-bar
                    variant="installments"
                    [label]="texts.progressLabel(purchase().description)"
                    [value]="percent()"
                    [valueText]="texts.progressText(covered(), purchase().totalInstallments)"
                />
                @if (purchase().advancedInstallments > 0) {
                    <span class="font-label text-label-md text-on-surface-variant">{{
                        texts.chargedAdvanced(purchase().paidInstallments, purchase().advancedInstallments)
                    }}</span>
                }
                @if (purchase().partialPaidInCents > 0) {
                    <span class="font-label text-label-md text-on-surface-variant">{{
                        texts.partialNote(partial())
                    }}</span>
                }
                @if (purchase().active && purchase().nextChargeDate; as date) {
                    <span class="font-label text-label-md text-on-surface-variant">{{
                        texts.nextCharge(date | zxDate: "short", nextAmount())
                    }}</span>
                }
            </div>
            <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-start sm:justify-between">
                <a
                    class="inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-primary hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    [routerLink]="['/tarjetas', purchase().id]"
                    >{{ texts.viewDetail }}<span class="sr-only"> de {{ purchase().description }}</span>
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_forward</span></a
                >
                <zx-installment-actions
                    class="sm:ml-auto sm:flex-1"
                    [purchase]="purchase()"
                    [cardName]="cardName()"
                    [cycleConflict]="cycleConflict()"
                    [canWrite]="canWrite()"
                    (changed)="changed.emit($event)"
                    (gone)="gone.emit()"
                />
            </div>
        </article>
    `,
})
export class InstallmentCardComponent {
    readonly purchase = input.required<InstallmentPurchase>();
    readonly cardName = input.required<string>();
    readonly cycleConflict = input<CycleConflict | null>(null);
    readonly canWrite = input(false);
    readonly changed = output<InstallmentPurchase>();
    readonly gone = output();

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly status = computed(() => statusMeta(this.purchase().status));
    protected readonly covered = computed(() => coveredCount(this.purchase()));
    protected readonly percent = computed(() => coveredPercent(this.purchase()));
    protected readonly monthly = computed(() => formatMoney(this.purchase().monthlyPaymentInCents));
    protected readonly total = computed(() => formatMoney(this.purchase().totalAmountInCents));
    protected readonly partial = computed(() => formatMoney(this.purchase().partialPaidInCents));
    protected readonly nextAmount = computed(() => formatMoney(this.purchase().nextChargeAmountInCents));
}
