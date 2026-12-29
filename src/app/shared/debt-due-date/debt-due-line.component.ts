import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { BadgeComponent } from "../badge/badge.component";
import { todayCivil } from "../format/civil-date";
import { NOW, TIME_ZONE } from "../format/clock";
import { formatDate } from "../format/date";
import { DUE_DATE_TEXTS } from "./due-date-texts";
import { isOverdue } from "./overdue";

@Component({
    selector: "zx-debt-due-line",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent],
    host: { class: "flex flex-wrap items-center gap-gutter-sm empty:hidden" },
    template: `
        @if (text(); as line) {
            <span data-testid="due-date">{{ line }}</span>
        }
        @if (overdue()) {
            <zx-badge tone="error" icon="event_busy" data-testid="overdue-badge">{{ texts.overdue }}</zx-badge>
        }
    `,
})
export class DebtDueLineComponent {
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly dueDate = input.required<string | null>();
    readonly open = input.required<boolean>();

    protected readonly texts = DUE_DATE_TEXTS;
    protected readonly overdue = computed(() =>
        isOverdue(this.dueDate(), this.open(), todayCivil(this.now(), this.timeZone)),
    );
    protected readonly text = computed(() => {
        const date = this.dueDate();
        if (date === null) {
            return this.open() ? this.texts.none : null;
        }
        const shown = formatDate(date, { now: this.now(), timeZone: this.timeZone }, "medium");
        if (!this.open()) {
            return this.texts.closed(shown);
        }
        return this.overdue() ? this.texts.wasDue(shown) : this.texts.due(shown);
    });
}
