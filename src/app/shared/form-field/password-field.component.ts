import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { FieldBase } from "./field-base";

@Component({
    selector: "zx-password-field",
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <label data-field-label [for]="inputId" class="font-label text-label-lg text-on-surface">{{ label() }}</label>
        <div class="relative flex items-center">
            <input
                #control
                [id]="inputId"
                [class]="inputClasses() + ' pr-12'"
                [type]="visible() ? 'text' : 'password'"
                [value]="value()"
                [disabled]="disabled()"
                [attr.autocomplete]="autocomplete()"
                [attr.placeholder]="placeholder() ?? null"
                [attr.aria-invalid]="showErrors() ? 'true' : null"
                [attr.aria-describedby]="describedBy()"
                [class.zx-field-shake]="shaking()"
                (animationend)="shaking.set(false)"
                (input)="onInput($event)"
                (blur)="touch.emit()"
            />
            <button
                type="button"
                class="text-on-surface-variant hover:text-on-surface absolute right-0 flex h-11 w-11 items-center justify-center rounded transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
                [attr.aria-label]="toggleLabel()"
                [attr.aria-pressed]="visible() ? 'true' : 'false'"
                [disabled]="disabled()"
                (mousedown)="$event.preventDefault()"
                (click)="visible.set(!visible())"
            >
                <span class="material-symbols-outlined text-title-lg" aria-hidden="true">{{
                    visible() ? "visibility_off" : "visibility"
                }}</span>
            </button>
        </div>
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
export class PasswordFieldComponent extends FieldBase {
    readonly autocomplete = input.required<"current-password" | "new-password">();
    protected readonly visible = signal(false);
    protected readonly toggleLabel = computed(() => (this.visible() ? "Ocultar contraseña" : "Mostrar contraseña"));
}
