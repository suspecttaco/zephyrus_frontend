import { ChangeDetectionStrategy, Component, inject, input, output } from "@angular/core";
import { ButtonComponent, ConfirmDialogService, formatMoney } from "@app/shared";
import type { Loan } from "./loans-investments-model";
import { LI_TEXTS } from "./loans-investments-texts";

@Component({
    selector: "zx-liquidate-action",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent],
    host: { class: "contents" },
    template: `
        <button
            zxButton
            type="button"
            variant="secondary"
            data-testid="liquidate"
            [loading]="busy()"
            [loadingLabel]="working"
            (click)="ask()"
        >
            {{ texts.liquidate }}
        </button>
    `,
})
export class LiquidateActionComponent {
    private readonly dialog = inject(ConfirmDialogService);

    readonly loan = input.required<Loan>();
    readonly busy = input(false);
    readonly confirmed = output();

    protected readonly texts = LI_TEXTS.loanDetail;
    protected readonly working = LI_TEXTS.working;

    protected async ask(): Promise<void> {
        const loan = this.loan();
        const accepted = await this.dialog.confirm({
            title: this.texts.liquidateTitle,
            message: `${this.texts.liquidateMessage(loan.description, formatMoney(loan.remainingInCents))} ${this.texts.moneyNotice}`,
            confirmLabel: this.texts.liquidateConfirm,
            cancelLabel: LI_TEXTS.cancel,
            destructive: true,
            icon: "handshake",
        });
        if (accepted) {
            this.confirmed.emit();
        }
    }
}
