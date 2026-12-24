import { ChangeDetectionStrategy, Component, input, model } from "@angular/core";
import { nextFieldId } from "../form-field/field-ids";

@Component({
    selector: "zx-switch",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex min-h-11 items-center justify-between gap-gutter-md" },
    template: `
        <span class="flex min-w-0 flex-col">
            <span
                [id]="labelId"
                class="font-label text-on-surface"
                [class]="large() ? 'text-title-md sm:text-label-lg' : 'text-label-lg'"
                >{{ label() }}</span
            >
            @if (hint(); as text) {
                <span
                    [id]="hintId"
                    class="font-label text-on-surface-variant"
                    [class]="large() ? 'text-body-md sm:text-label-md' : 'text-label-md'"
                    >{{ text }}</span
                >
            }
        </span>
        <button
            type="button"
            role="switch"
            class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60"
            [attr.aria-checked]="checked() ? 'true' : 'false'"
            [attr.aria-label]="buttonLabel() ?? null"
            [attr.aria-labelledby]="buttonLabel() === undefined ? labelId : null"
            [attr.aria-describedby]="hint() ? hintId : null"
            [disabled]="disabled()"
            (click)="checked.set(!checked())"
        >
            @if (large()) {
                <span
                    class="inline-flex h-7 w-12 items-center rounded-full border p-px transition-colors duration-state-change"
                    [class]="checked() ? 'border-primary bg-primary' : 'border-outline bg-surface-container'"
                    aria-hidden="true"
                >
                    <span
                        class="h-[1.375rem] w-[1.375rem] rounded-full shadow-sm transition-transform duration-state-change sm:h-6 sm:w-6"
                        [class]="checked() ? 'bg-on-primary sm:bg-surface' : 'bg-on-surface-variant'"
                        [class.translate-x-5]="checked()"
                    ></span>
                </span>
            } @else {
                <span
                    class="inline-flex h-6 w-11 items-center rounded-full p-1 transition-colors duration-state-change"
                    [class.bg-primary]="checked()"
                    [class.bg-surface-container]="!checked()"
                    [class.ring-1]="!checked()"
                    [class.ring-inset]="!checked()"
                    [class.ring-outline]="!checked()"
                    aria-hidden="true"
                >
                    <span
                        class="h-4 w-4 rounded-full transition-transform duration-state-change"
                        [class.bg-on-primary]="checked()"
                        [class.bg-on-surface-variant]="!checked()"
                        [class.translate-x-5]="checked()"
                    ></span>
                </span>
            }
        </button>
    `,
})
export class SwitchComponent {
    readonly checked = model(false);
    readonly label = input.required<string>();
    readonly hint = input<string>();
    readonly disabled = input(false);
    // Interruptor de 28 × 48 px y ayuda por ancho de la pantalla de perfil.
    readonly large = input(false);
    readonly buttonLabel = input<string>();

    private readonly id = nextFieldId();
    protected readonly labelId = `${this.id}-label`;
    protected readonly hintId = `${this.id}-hint`;
}
