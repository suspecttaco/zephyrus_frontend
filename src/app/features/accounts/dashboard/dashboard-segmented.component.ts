import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, model, viewChildren } from "@angular/core";
import type { ChipOption } from "@app/shared";

const BUTTON =
    "min-h-11 rounded-full px-gutter-md font-label text-label-md transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";
const ACTIVE = "bg-primary font-semibold text-on-primary";
const IDLE = "font-medium text-on-surface-variant hover:text-on-surface";

@Component({
    selector: "zx-dashboard-segmented",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <div
            role="group"
            class="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-surface-container-high p-0.5"
            [attr.aria-label]="label()"
        >
            @for (option of options(); track option.value) {
                <button
                    #segment
                    type="button"
                    class="whitespace-nowrap"
                    [class]="segmentClasses(option)"
                    [attr.aria-pressed]="option.value === value() ? 'true' : 'false'"
                    [tabindex]="option.value === tabStop() ? 0 : -1"
                    (click)="value.set(option.value)"
                    (keydown)="onKeydown($event, option)"
                >
                    {{ option.label }}
                </button>
            }
        </div>
    `,
})
export class DashboardSegmentedComponent {
    readonly value = model("");
    readonly options = input.required<readonly ChipOption[]>();
    readonly label = input.required<string>();

    private readonly segments = viewChildren<ElementRef<HTMLButtonElement>>("segment");

    protected readonly tabStop = computed(
        () => (this.options().find((option) => option.value === this.value()) ?? this.options().at(0))?.value,
    );

    protected segmentClasses(option: ChipOption): string {
        return `${BUTTON} ${option.value === this.value() ? ACTIVE : IDLE}`;
    }

    protected onKeydown(event: KeyboardEvent, current: ChipOption): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) {
            return;
        }
        event.preventDefault();
        const count = this.options().length;
        const index = (this.options().indexOf(current) + step + count) % count;
        this.segments()[index].nativeElement.focus();
    }
}
