import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, model, output, viewChildren } from "@angular/core";

export interface ChipOption {
    value: string;
    label: string;
}

const CHIP =
    "min-h-11 rounded-full border px-gutter-md py-gutter-xs font-label text-label-lg transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";
const ACTIVE = "border-primary bg-primary text-on-primary";
const SOFT_CHIP =
    "min-h-11 rounded-full border px-gutter-md font-label text-label-md transition-colors duration-state-change md:min-h-10 " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";
const SOFT_ACTIVE = "border-transparent bg-primary-container text-on-primary-container";
const SOFT_IDLE = "border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface";
const SOLID_CHIP =
    "min-h-11 rounded-full border px-gutter-md font-label text-label-md transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";
const IDLE = "border-outline-variant bg-surface text-on-surface hover:bg-surface-container-low";

@Component({
    selector: "zx-chip-group",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <div
            role="group"
            class="flex flex-wrap"
            [class]="soft() || tight() ? 'gap-gutter-xs' : 'gap-gutter-sm'"
            [attr.aria-label]="label()"
        >
            @for (option of options(); track option.value) {
                <button
                    #chip
                    type="button"
                    [class]="chipClasses(option)"
                    [attr.aria-pressed]="option.value === value() ? 'true' : 'false'"
                    [tabindex]="option.value === tabStop() ? 0 : -1"
                    (click)="pick(option.value)"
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
    // Chips de las listas rediseñadas: texto label-md, activo en `primary-container`.
    readonly soft = input(false);
    // Selector de periodo de presupuestos: texto label-md y activo en `primary`.
    readonly solid = input(false);
    // El mockup de reportes separa los chips 4 px.
    readonly tight = input(false);
    // Fila secundaria de filtros del mockup de actividad: 36 px desde escritorio.
    readonly short = input(false);
    // También al pulsar el chip ya activo, cuando `valueChange` no emite.
    readonly pressed = output<string>();

    private readonly chips = viewChildren<ElementRef<HTMLButtonElement>>("chip");

    protected readonly tabStop = computed(
        () => (this.options().find((option) => option.value === this.value()) ?? this.options().at(0))?.value,
    );

    protected pick(value: string): void {
        this.value.set(value);
        this.pressed.emit(value);
    }

    protected chipClasses(option: ChipOption): string {
        const active = option.value === this.value();
        if (this.solid()) {
            const size = this.short() ? "md:min-h-9" : "md:min-h-10";
            return `${SOLID_CHIP} ${size} ${active ? ACTIVE : SOFT_IDLE}`;
        }
        if (this.soft()) {
            return `${SOFT_CHIP} ${active ? SOFT_ACTIVE : SOFT_IDLE}`;
        }
        return `${CHIP} ${active ? ACTIVE : IDLE}`;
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
