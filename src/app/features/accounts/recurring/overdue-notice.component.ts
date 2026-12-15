import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    signal,
    type AnimationCallbackEvent,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import { AlertComponent, leavePane, NOW, paneClass, TIME_ZONE, todayCivil } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { RecurringApi } from "./recurring-api.service";
import { OCCURRENCES_LIMIT, overdueWindow, type OccurrencePage } from "./recurring-model";
import { RECURRING_TEXTS } from "./recurring-texts";

@Component({
    selector: "zx-overdue-notice",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, RouterLink],
    host: { class: "grid empty:hidden" },
    template: `
        @if (summary(); as info) {
            <div [class]="paneClass" (animate.leave)="leave($event)">
                <div class="min-h-0">
                    <zx-alert variant="warning" icon="event_busy">
                        {{ info.text }}
                        <a
                            class="ml-gutter-sm inline-flex min-h-11 items-center rounded font-label text-label-md underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            routerLink="/pagos-recurrentes"
                            [queryParams]="info.query"
                            >{{ texts.viewOverdue }}</a
                        >
                    </zx-alert>
                </div>
            </div>
        }
    `,
})
export class OverdueNoticeComponent {
    private readonly api = inject(RecurringApi);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = RECURRING_TEXTS;
    protected readonly paneClass = paneClass("forward");
    private readonly data = signal<OccurrencePage | null>(null);

    protected readonly summary = computed(() => {
        const page = this.data();
        const overdue = (page?.data ?? []).filter((item) => item.status === "OVERDUE");
        if (page === null || overdue.length === 0) {
            return null;
        }
        const oldest = overdue.reduce((first, item) => (item.date < first.date ? item : first)).date;
        return {
            text: this.texts.overdueNotice(overdue.length, page.totalPages > 1),
            query: { vista: "calendario", mes: oldest.slice(0, 7), estado: "pendientes" },
        };
    });

    constructor() {
        void this.load();
    }

    protected leave(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    private async load(): Promise<void> {
        const { from, to } = overdueWindow(todayCivil(this.now(), this.timeZone));
        try {
            this.data.set(await firstValueFrom(this.api.occurrences({ from, to, page: 1, limit: OCCURRENCES_LIMIT })));
        } catch {
            this.data.set(null);
        }
    }
}
