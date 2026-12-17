import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type ProgressVariant = "normal" | "installments" | "warning" | "exceeded";

const FILLS: Record<ProgressVariant, string> = {
    normal: "bg-primary",
    installments: "bg-success",
    warning: "bg-warning",
    exceeded: "bg-error",
};

@Component({
    selector: "zx-progress-bar",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        role: "progressbar",
        class: "block h-2.5 w-full overflow-hidden rounded-full",
        "[class.bg-surface-container]": "variant() !== 'exceeded'",
        "[class.bg-error-container]": "variant() === 'exceeded'",
        "aria-valuemin": "0",
        "aria-valuemax": "100",
        "[attr.aria-valuenow]": "percent()",
        "[attr.aria-label]": "label()",
        "[attr.aria-valuetext]": "valueText() ?? null",
    },
    template: `
        <div
            class="zx-bar-fill h-full rounded-full transition-[width] duration-state-change motion-reduce:transition-none"
            [class]="fill()"
            [style.width.%]="percent()"
        ></div>
    `,
})
export class ProgressBarComponent {
    readonly label = input.required<string>();
    readonly value = input.required<number>();
    readonly variant = input<ProgressVariant>("normal");
    readonly valueText = input<string>();

    protected readonly percent = computed(() => {
        const value = this.value();
        return Number.isNaN(value) ? 0 : Math.min(100, Math.max(0, value));
    });
    protected readonly fill = computed(() => FILLS[this.variant()]);
}
