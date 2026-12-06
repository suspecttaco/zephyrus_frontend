import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { DatePipe, MoneyPipe, ProgressBarComponent } from "@app/shared";
import type { PendingInstallment } from "./account-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";

@Component({
    selector: "zx-installments-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, MoneyPipe, ProgressBarComponent],
    host: { class: "block" },
    template: `
        @if (items().length === 0) {
            <p class="text-body-md text-on-surface-variant">{{ texts.installmentsEmpty }}</p>
        } @else {
            <ul class="m-0 flex list-none flex-col gap-gutter-lg p-0">
                @for (item of items(); track item.purchaseId) {
                    <li class="flex flex-col gap-gutter-xs">
                        <div class="flex items-center justify-between gap-gutter-sm">
                            <span class="font-title text-title-md text-on-surface break-words">{{
                                item.description
                            }}</span>
                            <span class="shrink-0 font-label text-label-md text-primary tabular-nums">{{
                                texts.installmentProgress(item.paidInstallments, item.totalInstallments)
                            }}</span>
                        </div>
                        <zx-progress-bar
                            variant="installments"
                            [label]="item.description"
                            [value]="percent(item)"
                            [valueText]="texts.installmentProgress(item.paidInstallments, item.totalInstallments)"
                        />
                        <span class="font-label text-label-md text-on-surface-variant">{{
                            texts.installmentRemaining(
                                item.remainingDebtInCents | zxMoney,
                                item.monthlyPaymentInCents | zxMoney
                            )
                        }}</span>
                        @if (item.nextChargeDate; as date) {
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.installmentNext(date | zxDate: "short", item.nextChargeAmountInCents | zxMoney)
                            }}</span>
                        }
                    </li>
                }
            </ul>
            <p
                class="mt-gutter-lg border-t border-outline-variant pt-gutter-sm font-title text-title-md text-on-surface tabular-nums"
            >
                {{ texts.installmentsTotal(total() | zxMoney) }}
            </p>
        }
    `,
})
export class InstallmentsListComponent {
    readonly items = input.required<readonly PendingInstallment[]>();
    readonly total = input.required<number>();

    protected readonly texts = ACCOUNT_TEXTS;

    protected percent(item: PendingInstallment): number {
        return item.totalInstallments > 0 ? Math.round((item.paidInstallments / item.totalInstallments) * 100) : 0;
    }
}
