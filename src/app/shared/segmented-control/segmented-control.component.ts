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
const PILL_OPTION =
    "min-h-11 rounded-full px-gutter-md font-label text-label-md transition duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60 " +
    "active:scale-[0.98] motion-reduce:active:scale-100 sm:min-h-8";
const BOXED_OPTION =
    "min-h-11 rounded-md px-gutter-md font-label text-label-lg transition duration-state-change md:min-h-0 md:py-2 " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60";
const NARROW_OPTION =
    "min-h-11 rounded-md px-gutter-md font-label text-label-md transition duration-state-change md:min-h-0 md:py-1.5 " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60";
const PILL_SELECTED = "bg-surface text-on-surface shadow-sm";
const PILL_IDLE = "text-on-surface-variant hover:text-on-surface";

@Component({
    selector: "zx-segmented-control",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <div
            role="radiogroup"
            [class]="groupClasses()"
            [attr.aria-label]="label()"
            [attr.aria-disabled]="disabled() ? 'true' : null"
            [style.grid-template-columns]="
                pill() || boxed() ? 'repeat(' + options().length + ', minmax(0, 1fr))' : null
            "
        >
            @if (selectedIndex() >= 0 && !pill() && !boxed()) {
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
    // Forma de píldora de los mockups del hogar: sin indicador deslizante, la opción activa lleva superficie y sombra.
    readonly pill = input(false);
    // Forma de pestañas en caja de los modales rediseñados; con `size="md"`, la caja estrecha de administración.
    readonly boxed = input(false);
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

    protected groupClasses(): string {
        if (this.boxed() && this.size() === "md") {
            return "inline-flex rounded-lg border border-outline-variant bg-surface-container p-1";
        }
        if (this.boxed()) {
            return "grid rounded-lg border border-outline-variant bg-surface-container p-1";
        }
        return this.pill()
            ? "grid rounded-full border border-outline-variant bg-surface-container p-1"
            : "relative flex gap-gutter-xs rounded border border-outline-variant bg-surface-container-low p-gutter-xs";
    }

    protected optionClasses(option: SegmentedOption): string {
        if (this.boxed()) {
            const shape = this.size() === "md" ? NARROW_OPTION : BOXED_OPTION;
            return `${shape} ${option.value === this.value() ? PILL_SELECTED : PILL_IDLE}`;
        }
        if (this.pill()) {
            return `${PILL_OPTION} ${option.value === this.value() ? PILL_SELECTED : PILL_IDLE}`;
        }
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
