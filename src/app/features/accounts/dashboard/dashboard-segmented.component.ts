import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, model, viewChildren } from "@angular/core";
import type { ChipOption } from "@app/shared";

const BUTTON =
    "min-h-11 whitespace-nowrap rounded-full border px-gutter-md font-label text-label-md transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 " +
    "md:min-h-8 md:border-0 md:text-xs";
const ACTIVE = "border-transparent bg-primary text-on-primary md:font-semibold";
const IDLE =
    "border-outline-variant bg-surface text-on-surface-variant md:bg-transparent md:font-medium md:hover:text-on-surface";

@Component({
    selector: "zx-dashboard-segmented",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block max-w-full" },
    template: `
        <div
            role="group"
            class="flex max-w-full items-center gap-gutter-xs overflow-x-auto pb-gutter-xs md:inline-flex md:gap-0.5 md:overflow-visible md:rounded-full md:bg-surface-container md:p-0.5"
            [attr.aria-label]="label()"
        >
            @for (option of options(); track option.value) {
                <button
                    #segment
                    type="button"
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
    readonly tight = input(false);

    private readonly segments = viewChildren<ElementRef<HTMLButtonElement>>("segment");

    protected readonly tabStop = computed(
        () => (this.options().find((option) => option.value === this.value()) ?? this.options().at(0))?.value,
    );

    protected segmentClasses(option: ChipOption): string {
        return `${BUTTON} ${this.tight() ? "md:px-2.5" : "md:px-3"} ${option.value === this.value() ? ACTIVE : IDLE}`;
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
