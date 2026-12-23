import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { ValueFlashDirective } from "@app/shared";

export type StatTone = "default" | "positive" | "negative";

const TONES: Record<StatTone, string> = {
    default: "text-on-surface",
    positive: "text-primary",
    negative: "text-error",
};

@Component({
    selector: "zx-stat",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ValueFlashDirective],
    host: { class: "flex min-w-0 flex-col gap-1", role: "group", "[attr.aria-label]": "label()" },
    template: `
        <span class="font-label text-label-sm text-on-surface-variant" aria-hidden="true">{{ label() }}</span>
        <span
            class="font-mono font-medium tabular-nums [overflow-wrap:anywhere]"
            [class]="valueClasses()"
            data-testid="stat-value"
            [zxValueFlash]="value()"
            >{{ value() }}</span
        >
        @if (hint(); as text) {
            <span class="font-label text-label-sm text-on-surface-variant" data-testid="stat-hint">{{ text }}</span>
        }
    `,
})
export class StatComponent {
    readonly label = input.required<string>();
    readonly value = input.required<string>();
    readonly hint = input<string>();
    readonly tone = input<StatTone>("default");
    readonly size = input<"lg" | "md">("lg");

    protected readonly valueClasses = computed(
        () => `${this.size() === "lg" ? "text-title-lg" : "text-title-md"} ${TONES[this.tone()]}`,
    );
}
