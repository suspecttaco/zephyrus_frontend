import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, model, viewChildren } from "@angular/core";

export interface ChipOption {
    value: string;
    label: string;
}

const CHIP =
    "min-h-11 rounded-full border px-gutter-md py-gutter-xs font-label text-label-lg transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";
const ACTIVE = "border-primary bg-primary text-on-primary";
const IDLE = "border-outline-variant bg-surface text-on-surface hover:bg-surface-container-low";

@Component({
    selector: "zx-chip-group",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <div role="group" class="flex flex-wrap gap-gutter-sm" [attr.aria-label]="label()">
            @for (option of options(); track option.value) {
                <button
                    #chip
                    type="button"
                    [class]="chipClasses(option)"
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
export class ChipGroupComponent {
    readonly value = model("");
    readonly options = input.required<readonly ChipOption[]>();
    readonly label = input.required<string>();

    private readonly chips = viewChildren<ElementRef<HTMLButtonElement>>("chip");

    protected readonly tabStop = computed(
        () => (this.options().find((option) => option.value === this.value()) ?? this.options().at(0))?.value,
    );

    protected chipClasses(option: ChipOption): string {
        return `${CHIP} ${option.value === this.value() ? ACTIVE : IDLE}`;
    }

    protected onKeydown(event: KeyboardEvent, current: ChipOption): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) {
            return;
        }
        event.preventDefault();
        const count = this.options().length;
        const index = (this.options().indexOf(current) + step + count) % count;
        this.chips()[index].nativeElement.focus();
    }
}
