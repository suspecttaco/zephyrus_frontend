import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { BadgeComponent } from "@app/shared";
import { personalStatusMeta } from "./people-model";

@Component({
    selector: "zx-personal-debt-status",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent],
    host: { class: "inline-block" },
    template: `<zx-badge [tone]="meta().tone" [icon]="meta().icon" data-testid="status-badge">{{
        meta().label
    }}</zx-badge>`,
})
export class DebtStatusComponent {
    readonly status = input.required<string>();

    protected readonly meta = computed(() => personalStatusMeta(this.status()));
}
