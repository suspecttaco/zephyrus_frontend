import { ChangeDetectionStrategy, Component, input, model, output } from "@angular/core";
import type { FormCheckboxControl } from "@angular/forms/signals";
import { nextFieldId } from "../form-field/field-ids";

@Component({
    selector: "zx-checkbox",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-col gap-gutter-xs" },
    template: `
        <label
            [for]="inputId"
            class="flex min-h-11 cursor-pointer items-center gap-gutter-sm"
            [class.cursor-not-allowed]="disabled()"
            [class.opacity-60]="disabled()"
        >
            <span class="relative inline-flex h-5 w-5 shrink-0">
                <input
                    [id]="inputId"
                    type="checkbox"
                    class="peer absolute inset-0 h-full w-full cursor-[inherit] opacity-0"
                    [checked]="checked()"
                    [disabled]="disabled()"
                    [attr.aria-describedby]="hint() ? hintId : null"
                    (change)="onChange($event)"
                    (blur)="touch.emit()"
                />
                <span
                    class="pointer-events-none inline-flex h-5 w-5 items-center justify-center rounded-sm border transition-colors duration-state-change peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface"
                    [class]="
                        checked() ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface'
                    "
                    aria-hidden="true"
                >
                    <span
                        class="material-symbols-outlined text-title-md transition-opacity duration-state-change"
                        [class.opacity-0]="!checked()"
                        >check</span
                    >
                </span>
            </span>
            <span class="font-body text-body-md text-on-surface">{{ label() }}</span>
        </label>
        @if (hint(); as text) {
            <span [id]="hintId" class="font-label text-label-md text-on-surface-variant">{{ text }}</span>
        }
    `,
})
export class CheckboxComponent implements FormCheckboxControl {
    readonly checked = model(false);
    readonly label = input.required<string>();
    readonly hint = input<string>();
    readonly disabled = input(false);
    readonly touch = output();

    protected readonly inputId = nextFieldId();
    protected readonly hintId = `${this.inputId}-hint`;

    protected onChange(event: Event): void {
        this.checked.set((event.target as HTMLInputElement).checked);
    }
}
