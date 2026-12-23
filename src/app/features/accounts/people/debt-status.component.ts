import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { debtChipClasses } from "@app/shared";
import { personalStatusMeta } from "./people-model";

@Component({
    selector: "zx-personal-debt-status",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "inline-block" },
    template: `
        <span [class]="classes()" data-testid="status-badge">
            <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{ meta().icon }}</span>
            <span>{{ meta().label }}</span>
        </span>
    `,
})
export class DebtStatusComponent {
    readonly status = input.required<string>();

    protected readonly meta = computed(() => personalStatusMeta(this.status()));
    protected readonly classes = computed(() => debtChipClasses(this.meta().tone, "row"));
}
