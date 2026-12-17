import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { FieldBase } from "./field-base";

export interface SelectOption {
    value: string;
    label: string;
    disabled?: boolean;
}

@Component({
    selector: "zx-select-field",
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <label [for]="inputId" class="font-label text-label-lg text-on-surface">{{ label() }}</label>
        <div class="relative">
            <select
                #control
                [id]="inputId"
                [class]="inputClasses()"
                class="appearance-none pr-10"
                [disabled]="disabled()"
                [attr.aria-invalid]="showErrors() ? 'true' : null"
                [attr.aria-describedby]="describedBy()"
                [class.zx-field-shake]="shaking()"
                (animationend)="shaking.set(false)"
                (change)="onInput($event)"
                (blur)="touch.emit()"
            >
                @for (option of options(); track option.value) {
                    <option
                        [value]="option.value"
                        [disabled]="option.disabled === true"
                        [selected]="option.value === value()"
                    >
                        {{ option.label }}
                    </option>
                }
            </select>
            <span
                class="material-symbols-outlined pointer-events-none absolute inset-y-0 right-gutter-sm flex items-center text-title-md text-on-surface-variant"
                aria-hidden="true"
                >expand_more</span
            >
        </div>
        @if (hint(); as text) {
            <span [id]="hintId" class="font-label text-label-md text-on-surface-variant">{{ text }}</span>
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
export class SelectFieldComponent extends FieldBase {
    readonly options = input.required<readonly SelectOption[]>();
}
