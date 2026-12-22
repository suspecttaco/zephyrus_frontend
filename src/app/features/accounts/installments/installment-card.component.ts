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
            <div class="flex items-start justify-between gap-gutter-md">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <div class="flex flex-wrap items-center gap-gutter-sm">
                        <h3 class="font-headline text-title-lg text-on-surface break-words">
                            {{ purchase().description }}
                        </h3>
                        @if (accountName(); as name) {
                            <span
                                class="inline-flex items-center gap-gutter-xs rounded-full bg-surface-container px-gutter-sm py-0.5 font-label text-label-sm text-on-surface-variant"
                                data-testid="card-pill"
                            >
                                <span class="material-symbols-outlined text-[13px]" aria-hidden="true"
                                    >credit_card</span
                                >
                                {{ name }}
                            </span>
                        }
                    </div>
                    <p class="font-body text-body-md text-on-surface-variant tabular-nums">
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
                        class="w-fit rounded-sm font-mono text-headline-md tabular-nums text-on-surface"
                        [zxValueFlash]="purchase().remainingDebtInCents"
                        [zxValueFlashKey]="purchase().id + ':remaining'"
                        >{{ purchase().remainingDebtInCents | zxMoney }}</span
                    >
                    <span class="font-mono text-body-md text-on-surface-variant tabular-nums">{{
                        texts.ofTotal(total())
                    }}</span>
                </p>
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
                    <span class="font-label text-label-sm text-on-surface-variant tabular-nums">{{
                        texts.nextCharge(date | zxDate: "short", nextAmount())
                    }}</span>
                }
            </div>
            <div
                class="flex flex-col justify-between gap-gutter-md border-t border-outline-variant pt-gutter-md sm:flex-row sm:flex-wrap sm:items-center"
            >
                <a
                    class="inline-flex w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    [routerLink]="['/tarjetas', purchase().id]"
                    data-testid="view-detail"
                    >{{ texts.viewDetail }}<span class="sr-only"> de {{ purchase().description }}</span>
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span></a
                >
                <zx-installment-actions
                    [purchase]="purchase()"
                    [cardName]="cardName()"
                    [cycleConflict]="cycleConflict()"
                    [canWrite]="canWrite()"
                    [pill]="true"
                    [inline]="true"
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
    // Solo la lista de todas las tarjetas dibuja la pastilla con el nombre de la tarjeta.
    readonly accountName = input<string | null>(null);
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
