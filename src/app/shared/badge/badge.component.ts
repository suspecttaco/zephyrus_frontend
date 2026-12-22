import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type BadgeTone = "neutral" | "info" | "warning" | "success" | "error";

const BASE =
    "zx-surface-in inline-flex w-fit items-center gap-gutter-xs rounded-full px-gutter-sm py-gutter-xs font-label transition-colors duration-state-change";

const TONES: Record<BadgeTone, string> = {
    neutral: "bg-surface-container text-on-surface",
    info: "bg-surface-container-low text-primary",
    warning: "bg-warning-container text-on-warning-container",
    success: "bg-success-container text-on-success-container",
    error: "bg-error-container text-on-error-container",
};

const NEUTRAL_COMPACT = "bg-surface-container text-on-surface-variant";

@Component({
    selector: "zx-badge",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { "[class]": "classes()" },
    template: `
        @if (icon(); as name) {
            <span
                class="material-symbols-outlined"
                [class]="compact() ? 'text-[14px]' : 'text-body-md'"
                aria-hidden="true"
                >{{ name }}</span
            >
        }
        <span><ng-content /></span>
    `,
})
export class BadgeComponent {
    readonly tone = input<BadgeTone>("neutral");
    readonly icon = input<string>();
    // Medidas de las pantallas del hogar rediseñadas: texto label-sm, icono de 14 px y neutro en on-surface-variant.
    readonly compact = input(false);

    protected readonly classes = computed(() => {
        const compact = this.compact();
        const tone = compact && this.tone() === "neutral" ? NEUTRAL_COMPACT : TONES[this.tone()];
        return `${BASE} ${compact ? "text-label-sm" : "text-label-md"} ${tone}`;
    });
}
