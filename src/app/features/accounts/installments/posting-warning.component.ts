import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { AlertComponent, formatMoney } from "@app/shared";
import type { StatementWarning } from "./installment-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";

@Component({
    selector: "zx-posting-warning",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent],
    host: {
        class: "block rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        tabindex: "-1",
    },
    template: `
        <zx-alert variant="warning">
            <span class="flex flex-col gap-gutter-xs">
                @for (line of lines(); track line) {
                    <span>{{ line }}</span>
                }
            </span>
        </zx-alert>
    `,
})
export class PostingWarningComponent {
    readonly warnings = input.required<readonly StatementWarning[]>();
    readonly balanceInFavorInCents = input.required<number>();

    protected readonly lines = computed(() => {
        const balance = this.balanceInFavorInCents();
        return [
            ...(this.warnings().includes("CLOSED_STATEMENT_CHANGED") ? [INSTALLMENT_TEXTS.warningClosed] : []),
            ...(this.warnings().includes("PAID_STATEMENT_CHANGED") ? [INSTALLMENT_TEXTS.warningPaid] : []),
            ...(balance > 0 ? [INSTALLMENT_TEXTS.warningBalance(formatMoney(balance))] : []),
        ];
    });
}
