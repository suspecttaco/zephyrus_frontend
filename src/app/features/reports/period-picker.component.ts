import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { ChipGroupComponent, MonthStepperComponent, type ChipOption } from "@app/shared";
import { REPORTS_TEXTS } from "./reports-texts";
import { currentMonth, monthWindow, PERIOD_KEYS, type PeriodKey } from "./reports-time";

@Component({
    selector: "zx-period-picker",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ChipGroupComponent, MonthStepperComponent],
    host: { class: "flex flex-wrap items-center gap-gutter-md" },
    template: `
        <zx-chip-group
            [label]="texts.periodLabel"
            [options]="options"
            [value]="period()"
            (valueChange)="periodChange.emit(toKey($event))"
        />
        @if (period() === "mes") {
            <zx-month-stepper
                [label]="texts.monthStepper"
                [value]="month()"
                [min]="bounds().min"
                [max]="bounds().max"
                [current]="thisMonth()"
                (valueChange)="monthChange.emit($event)"
            />
        }
    `,
})
export class PeriodPickerComponent {
    readonly period = input.required<PeriodKey>();
    readonly month = input.required<string>();
    readonly now = input.required<Date>();
    readonly periodChange = output<PeriodKey>();
    readonly monthChange = output<string>();

    protected readonly texts = REPORTS_TEXTS.reports;
    protected readonly options: readonly ChipOption[] = PERIOD_KEYS.map((value) => ({
        value,
        label: REPORTS_TEXTS.reports.periods[value],
    }));
    protected readonly bounds = computed(() => monthWindow(this.now()));
    protected readonly thisMonth = computed(() => currentMonth(this.now()));

    protected toKey(value: string): PeriodKey {
        return PERIOD_KEYS.find((key) => key === value) ?? "mes";
    }
}
