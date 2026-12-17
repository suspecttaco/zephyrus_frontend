import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { monthLabel, shiftMonth } from "./month";

const ARROW =
    "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface " +
    "transition-colors duration-state-change hover:bg-surface-container-low active:scale-95 motion-reduce:active:scale-100 " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

@Component({
    selector: "zx-month-stepper",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-wrap items-center gap-gutter-sm", role: "group", "[attr.aria-label]": "label()" },
    template: `
        <button
            type="button"
            data-testid="month-previous"
            [class]="arrow"
            [attr.aria-label]="previousLabel()"
            [attr.aria-disabled]="atMin() ? 'true' : null"
            (click)="step(-1)"
        >
            <span class="material-symbols-outlined" aria-hidden="true">chevron_left</span>
        </button>
        <span
            class="min-w-40 text-center font-label text-label-lg capitalize text-on-surface"
            data-testid="month-label"
            aria-live="polite"
            aria-atomic="true"
            >{{ text() }}</span
        >
        <button
            type="button"
            data-testid="month-next"
            [class]="arrow"
            [attr.aria-label]="nextLabel()"
            [attr.aria-disabled]="atMax() ? 'true' : null"
            (click)="step(1)"
        >
            <span class="material-symbols-outlined" aria-hidden="true">chevron_right</span>
        </button>
        @if (current() !== null && current() !== value()) {
            <button
                type="button"
                data-testid="month-today"
                class="min-h-11 rounded-full px-gutter-md font-label text-label-lg text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                (click)="valueChange.emit(current() ?? value())"
            >
                {{ todayLabel() }}
            </button>
        }
    `,
})
export class MonthStepperComponent {
    readonly value = input.required<string>();
    readonly label = input("Mes");
    readonly min = input<string>();
    readonly max = input<string>();
    readonly current = input<string | null>(null);
    readonly previousLabel = input("Mes anterior");
    readonly nextLabel = input("Mes siguiente");
    readonly todayLabel = input("Este mes");
    readonly valueChange = output<string>();

    protected readonly arrow = ARROW;
    protected readonly text = computed(() => monthLabel(this.value()));
    protected readonly atMin = computed(() => {
        const min = this.min();
        return min !== undefined && this.value() <= min;
    });
    protected readonly atMax = computed(() => {
        const max = this.max();
        return max !== undefined && this.value() >= max;
    });

    protected step(delta: -1 | 1): void {
        if ((delta < 0 && this.atMin()) || (delta > 0 && this.atMax())) {
            return;
        }
        this.valueChange.emit(shiftMonth(this.value(), delta));
    }
}
