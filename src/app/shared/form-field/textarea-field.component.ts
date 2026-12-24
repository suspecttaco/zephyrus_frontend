import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { FieldBase } from "./field-base";

@Component({
    selector: "zx-textarea-field",
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <label data-field-label [for]="inputId" class="font-label text-label-lg text-on-surface">{{ label() }}</label>
        <textarea
            #control
            [id]="inputId"
            [class]="inputClasses()"
            [rows]="rows()"
            [value]="value()"
            [disabled]="disabled()"
            [attr.placeholder]="placeholder() ?? null"
            [attr.maxlength]="maxlength() ?? null"
            [attr.aria-invalid]="showErrors() ? 'true' : null"
            [attr.aria-describedby]="describedBy()"
            [class.zx-field-shake]="shaking()"
            (animationend)="shaking.set(false)"
            (input)="onInput($event)"
            (blur)="touch.emit()"
        ></textarea>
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
export class TextareaFieldComponent extends FieldBase {
    readonly rows = input(3);
    readonly maxlength = input<number>();
}
