import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { LimitUsage } from "@app/core/limits/limit-usage";
import { AlertComponent } from "../alert/alert.component";
import { leavePane } from "../overlay/pane-animation";

@Component({
    selector: "zx-limit-notice",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent],
    // Sin caja propia: con nada que avisar no deja hueco en la columna que lo contiene.
    host: { class: "contents" },
    template: `
        <div class="grid empty:hidden" [id]="usage().noticeId">
            @for (item of resource(); track item.tone) {
                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leave($event)">
                    <div class="min-h-0">
                        <zx-alert [variant]="item.tone" data-testid="limit-notice">{{ item.text }}</zx-alert>
                    </div>
                </div>
            }
        </div>
        <div class="grid empty:hidden">
            @for (item of writes(); track item.tone) {
                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leave($event)">
                    <div class="min-h-0">
                        <zx-alert [variant]="item.tone" data-testid="write-quota-notice">{{ item.text }}</zx-alert>
                    </div>
                </div>
            }
        </div>
    `,
})
export class LimitNoticeComponent {
    readonly usage = input.required<LimitUsage>();

    protected readonly resource = computed(() => {
        const notice = this.usage().notice();
        return notice === null ? [] : [notice];
    });
    protected readonly writes = computed(() => {
        const notice = this.usage().writes();
        return notice === null ? [] : [notice];
    });

    protected leave(event: Parameters<typeof leavePane>[0]): void {
        leavePane(event, "backward");
    }
}
