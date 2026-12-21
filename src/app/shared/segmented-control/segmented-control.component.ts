import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, model, output, viewChildren } from "@angular/core";
import type { FormValueControl } from "@angular/forms/signals";

export interface SegmentedOption {
    value: string;
    label: string;
    disabled?: boolean;
}

const OPTION =
    "relative z-10 min-h-11 flex-1 rounded-sm px-gutter-md py-gutter-xs font-label transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60";
const SELECTED = "text-primary border border-transparent";
const IDLE = "text-on-surface-variant hover:text-on-surface border border-transparent";

@Component({
    selector: "zx-segmented-control",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <div
            role="radiogroup"
            class="relative flex gap-gutter-xs rounded border border-outline-variant bg-surface-container-low p-gutter-xs"
            [attr.aria-label]="label()"
            [attr.aria-disabled]="disabled() ? 'true' : null"
        >
            @if (selectedIndex() >= 0) {
                <span
                    class="pointer-events-none absolute inset-y-gutter-xs left-gutter-xs rounded-sm border border-outline-variant bg-surface transition-transform duration-base ease-standard"
                    data-testid="segment-indicator"
                    aria-hidden="true"
                    [style.width]="indicatorWidth()"
                    [style.translate]="'calc(' + selectedIndex() * 100 + '% + ' + selectedIndex() * 4 + 'px) 0'"
                ></span>
            }
            @for (option of options(); track option.value) {
                <button
                    #radio
                    type="button"
                    role="radio"
                    [class]="optionClasses(option)"
                    [attr.aria-checked]="option.value === value() ? 'true' : 'false'"
                    [tabindex]="option.value === tabStop() ? 0 : -1"
                    [disabled]="isDisabled(option)"
                    (click)="select(option)"
                    (keydown)="onKeydown($event, option)"
                    (blur)="touch.emit()"
                >
                    {{ option.label }}
                </button>
            }
        </div>
    `,
})
export class SegmentedControlComponent implements FormValueControl<string> {
    readonly value = model("");
    readonly options = input.required<readonly SegmentedOption[]>();
    readonly label = input.required<string>();
    readonly disabled = input(false);
    readonly size = input<"md" | "lg">("lg");
    readonly touch = output();

    private readonly radios = viewChildren<ElementRef<HTMLButtonElement>>("radio");

    protected readonly selectedIndex = computed(() => this.options().findIndex((o) => o.value === this.value()));
    protected readonly indicatorWidth = computed(() => {
        const count = this.options().length;
        return `calc((100% - ${String((count + 1) * 4)}px) / ${String(count)})`;
    });

    protected readonly tabStop = computed(() => {
        const enabled = this.options().filter((option) => !this.isDisabled(option));
        return (enabled.find((option) => option.value === this.value()) ?? enabled.at(0))?.value;
    });

    focus(options?: FocusOptions): void {
        const index = this.options().findIndex((option) => option.value === this.tabStop());
        if (index >= 0) {
            this.radios()[index].nativeElement.focus(options);
        }
    }

    protected isDisabled(option: SegmentedOption): boolean {
        return this.disabled() || option.disabled === true;
    }

    protected optionClasses(option: SegmentedOption): string {
        return `${OPTION} ${this.size() === "md" ? "text-label-md" : "text-label-lg"} ${option.value === this.value() ? SELECTED : IDLE}`;
    }

    protected select(option: SegmentedOption): void {
        if (!this.isDisabled(option)) {
            this.value.set(option.value);
        }
    }

    protected onKeydown(event: KeyboardEvent, current: SegmentedOption): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) {
            return;
        }
        event.preventDefault();
        const all = this.options();
        const start = all.indexOf(current);
        for (let offset = 1; offset <= all.length; offset++) {
            const index = (start + step * offset + all.length * offset) % all.length;
            const candidate = all[index];
            if (!this.isDisabled(candidate)) {
                this.value.set(candidate.value);
                this.radios()[index].nativeElement.focus();
                return;
            }
        }
    }
}
