import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { FieldBase } from "./field-base";

@Component({
    selector: "zx-money-field",
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <label [for]="inputId" class="font-label text-label-lg text-on-surface">{{ label() }}</label>
        <div class="relative">
            <span
                class="pointer-events-none absolute inset-y-0 left-gutter-md flex items-center font-body text-body-md text-on-surface-variant"
                aria-hidden="true"
                >$</span
            >
            <input
                #control
                [id]="inputId"
                [class]="moneyClasses()"
                class="pl-8 tabular-nums"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                [value]="value()"
                [disabled]="disabled()"
                [attr.placeholder]="placeholder() ?? null"
                [attr.aria-invalid]="showErrors() ? 'true' : null"
                [attr.aria-describedby]="describedBy()"
                [class.zx-field-shake]="shaking()"
                (animationend)="shaking.set(false)"
                (input)="onInput($event)"
                (blur)="touch.emit()"
            />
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
export class MoneyFieldComponent extends FieldBase {
    readonly large = input(false);

    protected readonly moneyClasses = computed(() =>
        this.large() ? `${this.inputClasses()} text-title-lg! py-gutter-md!` : this.inputClasses(),
    );
}
