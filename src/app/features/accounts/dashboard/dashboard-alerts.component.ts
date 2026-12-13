import { ChangeDetectionStrategy, Component, computed, input, type AnimationCallbackEvent } from "@angular/core";
import { AlertComponent, leaveItem } from "@app/shared";
import { buildAlerts, type DashboardSummary } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-dashboard-alerts",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent],
    host: { class: "block" },
    template: `
        @if (list().shown.length > 0) {
            <section class="flex flex-col gap-gutter-sm" aria-labelledby="dash-alerts-title">
                <h2 id="dash-alerts-title" class="font-title text-title-lg text-on-surface">{{ texts.alertsTitle }}</h2>
                <div class="flex flex-col gap-gutter-sm">
                    @for (alert of list().shown; track alert.id; let i = $index) {
                        <zx-alert
                            class="zx-item-in"
                            [style.--zx-index]="i"
                            [variant]="alert.variant"
                            [icon]="alert.variant === 'info' ? 'notification_active' : undefined"
                            (animate.leave)="leave($event)"
                        >
                            {{ alert.text }}
                        </zx-alert>
                    }
                </div>
                @if (list().hidden > 0) {
                    <p class="font-label text-label-md text-on-surface-variant">
                        {{ texts.alertsMore(list().hidden) }}
                    </p>
                }
            </section>
        }
    `,
})
export class DashboardAlertsComponent {
    readonly summary = input.required<DashboardSummary>();

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly list = computed(() => buildAlerts(this.summary()));

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }
}
