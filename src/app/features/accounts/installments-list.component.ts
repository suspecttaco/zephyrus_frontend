import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { buttonClasses, DatePipe, MoneyPipe, ProgressBarComponent } from "@app/shared";
import type { PendingInstallment } from "./account-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";
import { coveredCount, coveredPercent } from "./installments/installment-model";

@Component({
    selector: "zx-installments-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, MoneyPipe, ProgressBarComponent, RouterLink],
    host: { class: "block" },
    template: `
        @if (items().length === 0) {
            <div class="flex flex-col items-start gap-gutter-sm">
                <p class="text-body-md text-on-surface-variant">{{ texts.installmentsEmpty }}</p>
                @if (canWrite()) {
                    <a
                        [class]="primaryClasses"
                        routerLink="/tarjetas/nueva"
                        [queryParams]="{ cuenta: accountId() }"
                        data-testid="new-installment"
                    >
                        {{ texts.newInstallment }}
                    </a>
                }
            </div>
        } @else {
            <ul class="m-0 flex list-none flex-col gap-gutter-lg p-0">
                @for (item of items(); track item.purchaseId) {
                    <li class="flex flex-col gap-gutter-xs">
                        <div class="flex items-center justify-between gap-gutter-sm">
                            <a
                                class="font-title text-title-md text-on-surface break-words rounded hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                [routerLink]="['/tarjetas', item.purchaseId]"
                                >{{ item.description }}</a
                            >
                            <span class="shrink-0 font-label text-label-md text-primary tabular-nums">{{
                                texts.installmentProgress(covered(item), item.totalInstallments)
                            }}</span>
                        </div>
                        <zx-progress-bar
                            variant="installments"
                            [label]="item.description"
                            [value]="percent(item)"
                            [valueText]="texts.installmentProgress(covered(item), item.totalInstallments)"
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
            @if (showTotal()) {
                <p
                    class="mt-gutter-lg border-t border-outline-variant pt-gutter-sm font-title text-title-md text-on-surface tabular-nums"
                >
                    {{ texts.installmentsTotal(total() | zxMoney) }}
                </p>
            }
        }
        @if (accountId(); as id) {
            <a
                class="mt-gutter-sm inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-primary hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                routerLink="/tarjetas"
                [queryParams]="{ cuenta: id }"
                data-testid="view-installments"
            >
                {{ texts.viewInstallments }}
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_forward</span>
            </a>
        }
    `,
})
export class InstallmentsListComponent {
    readonly items = input.required<readonly PendingInstallment[]>();
    readonly total = input.required<number>();
    readonly accountId = input("");
    readonly canWrite = input(false);
    readonly showTotal = input(true);

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");

    protected covered(item: PendingInstallment): number {
        return coveredCount(item);
    }

    protected percent(item: PendingInstallment): number {
        return coveredPercent(item);
    }
}
