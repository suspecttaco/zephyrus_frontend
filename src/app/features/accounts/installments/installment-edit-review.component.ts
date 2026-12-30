import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input } from "@angular/core";
import { AlertComponent, formatMoney } from "@app/shared";
import {
    coveredCount,
    formatPostingDate,
    type EditPurchaseResult,
    type InstallmentPurchase,
} from "./installment-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";
import { PostingWarningComponent } from "./posting-warning.component";

@Component({
    selector: "zx-installment-edit-review",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, PostingWarningComponent],
    host: {
        class: "flex flex-col gap-gutter-sm rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        role: "region",
        tabindex: "-1",
        "[attr.aria-label]": "texts.editReviewRegion",
    },
    template: `
        <ul
            class="m-0 flex list-none flex-col gap-gutter-xs p-0 font-body text-body-md tabular-nums text-on-surface"
            data-testid="edit-figures"
        >
            @for (line of figures(); track line) {
                <li>{{ line }}</li>
            }
        </ul>
        <ul
            class="m-0 flex list-none flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container p-gutter-md font-body text-body-md tabular-nums text-on-surface-variant"
            data-testid="edit-charges"
        >
            @for (line of charges(); track line) {
                <li>{{ line }}</li>
            } @empty {
                <li>{{ texts.noChargeChanges }}</li>
            }
        </ul>
        @if (hasWarnings()) {
            <zx-posting-warning
                [warnings]="result().warnings"
                [balanceInFavorInCents]="result().balanceInFavorInCents"
            />
        }
        @if (negativeCredit(); as message) {
            <zx-alert variant="warning">{{ message }}</zx-alert>
        }
    `,
})
export class InstallmentEditReviewComponent {
    readonly before = input.required<InstallmentPurchase>();
    readonly result = input.required<EditPurchaseResult>();

    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    protected readonly texts = INSTALLMENT_TEXTS;

    focus(): void {
        this.host.nativeElement.focus();
    }

    protected readonly figures = computed(() => {
        const before = this.before();
        const { purchase, cardDebtChangeInCents: change, availableCreditInCents: available } = this.result();
        const hasAdvances = [before, purchase].some(
            (data) => data.advancedInstallments > 0 || data.partialPaidInCents > 0,
        );
        return [
            INSTALLMENT_TEXTS.monthlyChange(
                INSTALLMENT_TEXTS.monthsOf(before.totalInstallments, formatMoney(before.monthlyPaymentInCents)),
                INSTALLMENT_TEXTS.monthsOf(purchase.totalInstallments, formatMoney(purchase.monthlyPaymentInCents)),
            ),
            ...(before.totalAmountInCents === purchase.totalAmountInCents
                ? []
                : [
                      INSTALLMENT_TEXTS.totalChange(
                          formatMoney(before.totalAmountInCents),
                          formatMoney(purchase.totalAmountInCents),
                      ),
                  ]),
            change === 0
                ? INSTALLMENT_TEXTS.cardDebtSame
                : change > 0
                  ? INSTALLMENT_TEXTS.cardDebtUp(formatMoney(change))
                  : INSTALLMENT_TEXTS.cardDebtDown(formatMoney(-change)),
            ...(available === null ? [] : [INSTALLMENT_TEXTS.resultingCredit(formatMoney(available))]),
            ...(before.status !== "SETTLED" && purchase.status === "SETTLED" ? [INSTALLMENT_TEXTS.willSettle] : []),
            ...(before.status === "SETTLED" && purchase.status === "ACTIVE" ? [INSTALLMENT_TEXTS.willReactivate] : []),
            ...(hasAdvances
                ? [
                      INSTALLMENT_TEXTS.coveredLine(
                          coveredCount(purchase),
                          purchase.totalInstallments,
                          INSTALLMENT_TEXTS.chargedAdvanced(purchase.paidInstallments, purchase.advancedInstallments),
                      ),
                  ]
                : []),
            ...(purchase.partialPaidInCents > 0
                ? [`${INSTALLMENT_TEXTS.partialNote(formatMoney(purchase.partialPaidInCents))}.`]
                : []),
        ];
    });

    protected readonly charges = computed(() => {
        const { adjusted, removed, created } = this.result().changes;
        return [
            ...adjusted.map((item) =>
                INSTALLMENT_TEXTS.adjustedLine(
                    item.installmentNumber,
                    formatMoney(item.fromInCents),
                    formatMoney(item.toInCents),
                    formatPostingDate(item.date),
                ),
            ),
            ...removed.map((item) =>
                INSTALLMENT_TEXTS.deletedLine(
                    item.installmentNumber,
                    formatMoney(item.amountInCents),
                    formatPostingDate(item.date),
                ),
            ),
            ...created.map((item) =>
                INSTALLMENT_TEXTS.createdLine(
                    item.installmentNumber,
                    formatMoney(item.amountInCents),
                    formatPostingDate(item.date),
                ),
            ),
        ];
    });

    protected readonly hasWarnings = computed(
        () => this.result().warnings.length > 0 || this.result().balanceInFavorInCents > 0,
    );
    protected readonly negativeCredit = computed(() => {
        const { availableCreditInCents: available, balanceInFavorInCents: balance } = this.result();
        return available !== null && available < 0
            ? INSTALLMENT_TEXTS.negativeCredit(formatMoney(available), balance > 0)
            : null;
    });
}
