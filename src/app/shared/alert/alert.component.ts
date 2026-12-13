import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type AlertVariant = "error" | "warning" | "info";

const TONES: Record<AlertVariant, string> = {
    error: "bg-error-container text-on-error-container",
    warning: "bg-warning-container text-on-warning-container border border-outline-variant",
    info: "bg-surface-container-low text-on-surface border border-outline-variant",
};

@Component({
    selector: "zx-alert",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        "[attr.role]": "variant() === 'error' ? 'alert' : 'status'",
        "[class]": "classes()",
    },
    template: `
        <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">{{ iconName() }}</span>
        <span class="font-label text-label-md"><ng-content /></span>
    `,
})
export class AlertComponent {
    readonly variant = input<AlertVariant>("error");
    readonly icon = input<string>();

    protected readonly iconName = computed(() => this.icon() ?? this.variant());
    protected readonly classes = computed(
        () => `zx-error-msg p-gutter-sm rounded flex items-center gap-gutter-sm ${TONES[this.variant()]}`,
    );
}
