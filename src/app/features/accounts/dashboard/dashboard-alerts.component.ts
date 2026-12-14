import { ChangeDetectionStrategy, Component, computed, input, type AnimationCallbackEvent } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AlertComponent, leaveItem } from "@app/shared";
import { buildAlerts, type DashboardSummary } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-dashboard-alerts",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, RouterLink],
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
                            @if (alert.link; as link) {
                                <a
                                    class="ml-gutter-sm inline-flex min-h-11 items-center rounded font-label text-label-md underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    [routerLink]="link.commands"
                                    [queryParams]="link.queryParams"
                                    >{{ link.label }}<span class="sr-only"> {{ link.context }}</span></a
                                >
                            }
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
    readonly canWrite = input(false);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly list = computed(() => buildAlerts(this.summary(), this.canWrite()));

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }
}
