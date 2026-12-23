import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { debtChipClasses } from "@app/shared";
import { metaOfListStatus } from "./shopping-model";

const DOTS = { info: "bg-primary", success: "bg-success", neutral: "bg-on-surface-variant" } as const;

@Component({
    selector: "zx-list-status-badge",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "inline-block shrink-0" },
    template: `
        <span [class]="classes()" data-testid="status">
            <span class="h-1.5 w-1.5 rounded-full" [class]="dot()" aria-hidden="true"></span>
            {{ meta().label }}
        </span>
    `,
})
export class ListStatusBadgeComponent {
    readonly status = input.required<string>();

    protected readonly meta = computed(() => metaOfListStatus(this.status()));
    protected readonly classes = computed(() => debtChipClasses(this.meta().tone, "row"));
    protected readonly dot = computed(() => DOTS[this.meta().tone]);
}
