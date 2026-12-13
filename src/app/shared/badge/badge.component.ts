import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type BadgeTone = "neutral" | "info" | "warning" | "success" | "error";

const BASE =
    "zx-surface-in inline-flex w-fit items-center gap-gutter-xs rounded-full px-gutter-sm py-gutter-xs font-label text-label-md transition-colors duration-state-change";

const TONES: Record<BadgeTone, string> = {
    neutral: "bg-surface-container text-on-surface",
    info: "bg-surface-container-low text-primary",
    warning: "bg-warning-container text-on-warning-container",
    success: "bg-success-container text-on-success-container",
    error: "bg-error-container text-on-error-container",
};

@Component({
    selector: "zx-badge",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { "[class]": "classes()" },
    template: `
        @if (icon(); as name) {
            <span class="material-symbols-outlined text-body-md" aria-hidden="true">{{ name }}</span>
        }
        <span><ng-content /></span>
    `,
})
export class BadgeComponent {
    readonly tone = input<BadgeTone>("neutral");
    readonly icon = input<string>();

    protected readonly classes = computed(() => `${BASE} ${TONES[this.tone()]}`);
}
