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
    host: { class: "inline-block" },
    template: `<span
        class="zx-surface-in inline-flex items-center gap-1 rounded-full px-gutter-sm py-0.5 font-label text-label-sm transition-colors duration-state-change"
        [class]="
            meta().tone === 'info'
                ? 'bg-primary-container text-on-primary-container'
                : 'bg-surface-container text-on-surface-variant'
        "
        data-testid="status-badge"
    >
        <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{ meta().icon }}</span>
        <span>{{ meta().label }}</span>
    </span>`,
})
export class InvestmentStatusComponent {
    readonly status = input.required<string>();

    protected readonly meta = computed(() => investmentStatusMeta(this.status()));
}
