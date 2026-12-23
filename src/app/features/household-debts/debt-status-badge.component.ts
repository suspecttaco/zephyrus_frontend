import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { statusMeta } from "@app/core/household-debts";
import { debtChipClasses, type DebtChipSize } from "@app/shared";

@Component({
    selector: "zx-debt-status",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "inline-block" },
    template: `
        <span [class]="classes()" data-testid="status-badge">
            @if (icon()) {
                <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{ meta().icon }}</span>
            }
            <span>{{ meta().label }}</span>
        </span>
    `,
})
export class DebtStatusComponent {
    readonly status = input.required<string>();
    readonly size = input<DebtChipSize>("row");
    readonly icon = input(false);

    protected readonly meta = computed(() => statusMeta(this.status()));
    protected readonly classes = computed(() => debtChipClasses(this.meta().tone, this.size()));
}
