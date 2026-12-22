import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type GroupChipTone = "success" | "primary" | "neutral";

const BASE =
    "zx-surface-in inline-flex items-center gap-1 rounded-full px-gutter-sm py-gutter-xs font-label text-label-sm";

const TONES: Record<GroupChipTone, string> = {
    success: "bg-success-container text-on-success-container",
    primary: "bg-primary-container text-on-primary-container",
    neutral: "bg-surface-container text-on-surface",
};

@Component({
    selector: "zx-group-chip",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { "[class]": "classes()" },
    template: `
        @if (icon(); as name) {
            <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{ name }}</span>
        }
        <span><ng-content /></span>
    `,
})
export class GroupChipComponent {
    readonly tone = input<GroupChipTone>("neutral");
    readonly icon = input<string>();

    protected readonly classes = computed(() => `${BASE} ${TONES[this.tone()]}`);
}
