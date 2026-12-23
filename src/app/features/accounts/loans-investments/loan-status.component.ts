import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { BadgeComponent } from "@app/shared";
import { investmentStatusMeta, loanStatusMeta } from "./loans-investments-model";

@Component({
    selector: "zx-loan-status",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent],
    host: { class: "inline-block" },
    template: `<zx-badge
        class="py-0.5!"
        [compact]="true"
        [tone]="meta().tone"
        [icon]="meta().icon"
        data-testid="status-badge"
        >{{ meta().label }}</zx-badge
    >`,
})
export class LoanStatusComponent {
    readonly status = input.required<string>();

    protected readonly meta = computed(() => loanStatusMeta(this.status()));
}

@Component({
    selector: "zx-investment-status",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent],
    host: { class: "inline-block" },
    template: `<zx-badge [tone]="meta().tone" [icon]="meta().icon" data-testid="status-badge">{{
        meta().label
    }}</zx-badge>`,
})
export class InvestmentStatusComponent {
    readonly status = input.required<string>();

    protected readonly meta = computed(() => investmentStatusMeta(this.status()));
}
