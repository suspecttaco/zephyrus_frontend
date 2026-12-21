import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type SplitBarVariant = "normal" | "warning" | "exceeded";

const OWN_FILLS: Record<SplitBarVariant, string> = {
    normal: "bg-primary",
    warning: "bg-warning",
    exceeded: "bg-error",
};

@Component({
    selector: "zx-split-bar",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        role: "img",
        class: "flex h-2.5 w-full overflow-hidden rounded-full bg-surface-container [&>:last-child]:rounded-r-full",
        "[attr.aria-label]": "label()",
    },
    template: `
        @if (own() > 0) {
            <div
                data-segment="own"
                class="zx-bar-fill h-full transition-[width] duration-state-change motion-reduce:transition-none"
                [class]="ownFill()"
                [style.width.%]="own()"
            ></div>
        }
        @if (owed() > 0) {
            <div
                data-segment="owed"
                class="zx-bar-fill h-full bg-info transition-[width] duration-state-change motion-reduce:transition-none"
                [style.width.%]="owed()"
            ></div>
        }
        @if (reserved() > 0) {
            <div
                data-segment="reserved"
                class="zx-bar-fill zx-reserved-stripes h-full transition-[width] duration-state-change motion-reduce:transition-none"
                [style.width.%]="reserved()"
            ></div>
        }
    `,
})
export class SplitBarComponent {
    readonly label = input.required<string>();
    readonly ownPercent = input.required<number>();
    readonly owedPercent = input.required<number>();
    readonly reservedPercent = input(0);
    readonly variant = input<SplitBarVariant>("normal");

    protected readonly own = computed(() => clamp(this.ownPercent()));
    protected readonly owed = computed(() => Math.min(clamp(this.owedPercent()), 100 - this.own()));
    protected readonly reserved = computed(() =>
        Math.min(clamp(this.reservedPercent()), 100 - this.own() - this.owed()),
    );
    protected readonly ownFill = computed(() => OWN_FILLS[this.variant()]);
}

function clamp(value: number): number {
    return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
}
