import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { statusMeta } from "@app/core/settlements";
import { BadgeComponent } from "@app/shared";

@Component({
    selector: "zx-settlement-status",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent],
    host: { class: "inline-block" },
    template: `<zx-badge [tone]="meta().tone" [icon]="meta().icon" data-testid="status-badge">{{
        meta().label
    }}</zx-badge>`,
})
export class SettlementStatusComponent {
    readonly status = input.required<string>();

    protected readonly meta = computed(() => statusMeta(this.status()));
}
