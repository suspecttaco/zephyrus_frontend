import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { FieldBase } from "./field-base";

@Component({
    selector: "zx-date-field",
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <label data-field-label [for]="inputId" class="font-label text-label-lg text-on-surface">{{ label() }}</label>
        <input
            #control
            [id]="inputId"
            [class]="inputClasses()"
            type="date"
            [value]="value()"
            [disabled]="disabled()"
            [attr.min]="notBefore() ?? min() ?? null"
            [attr.max]="max() ?? null"
            [attr.aria-invalid]="showErrors() ? 'true' : null"
            [attr.aria-describedby]="describedBy()"
            [class.zx-field-shake]="shaking()"
            (animationend)="shaking.set(false)"
            (input)="onInput($event)"
            (blur)="touch.emit()"
        />
        @if (hint(); as text) {
            <span [id]="hintId" class="font-label text-label-sm text-on-surface-variant">{{ text }}</span>
        }
        @if (showErrors()) {
            @for (key of [messageKey()]; track key) {
                <ul [id]="errorsId" class="zx-error-msg m-0 flex list-none flex-col gap-gutter-xs p-0">
                    @for (message of messages(); track message) {
                        <li class="font-label text-label-md text-error flex items-start gap-gutter-xs">
                            <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true"
                                >error</span
                            >
                            <span>{{ message }}</span>
                        </li>
                    }
                </ul>
            }
        }
    `,
})
export class DateFieldComponent extends FieldBase {
    readonly min = input<string>();
    // Los campos con formField no admiten enlazar `min`.
    readonly notBefore = input<string>();
    readonly max = input<string>();
}
