import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type AlertVariant = "error" | "warning";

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
    protected readonly classes = computed(() =>
        this.variant() === "error"
            ? "zx-error-msg p-gutter-sm rounded flex items-center gap-gutter-sm bg-error-container text-on-error-container"
            : "zx-error-msg p-gutter-sm rounded flex items-center gap-gutter-sm bg-warning-container text-on-warning-container border border-outline-variant",
    );
}
