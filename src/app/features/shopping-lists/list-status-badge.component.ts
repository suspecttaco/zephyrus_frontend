import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { BadgeComponent } from "@app/shared";
import { metaOfListStatus } from "./shopping-model";

@Component({
    selector: "zx-list-status-badge",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent],
    template: `<zx-badge [tone]="meta().tone" [icon]="meta().icon" data-testid="status">{{ meta().label }}</zx-badge>`,
})
export class ListStatusBadgeComponent {
    readonly status = input.required<string>();

    protected readonly meta = computed(() => metaOfListStatus(this.status()));
}
