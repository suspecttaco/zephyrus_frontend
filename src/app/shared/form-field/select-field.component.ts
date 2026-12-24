import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { FieldBase } from "./field-base";

export interface SelectOption {
    value: string;
    label: string;
    disabled?: boolean;
    group?: string;
}

interface OptionGroup {
    label: string | null;
    options: SelectOption[];
}

@Component({
    selector: "zx-select-field",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [NgTemplateOutlet],
    template: `
        <label data-field-label [for]="inputId" class="font-label text-label-lg text-on-surface">{{ label() }}</label>
        <div class="relative">
            <select
                #control
                [id]="inputId"
                [class]="inputClasses()"
                class="block appearance-none pr-10"
                [disabled]="disabled()"
                [attr.aria-invalid]="showErrors() ? 'true' : null"
                [attr.aria-describedby]="describedBy()"
                [class.zx-field-shake]="shaking()"
                (animationend)="shaking.set(false)"
                (change)="onInput($event)"
                (blur)="touch.emit()"
            >
                <ng-template #optionTemplate let-option>
                    <option
                        [value]="option.value"
                        [disabled]="option.disabled === true"
                        [selected]="option.value === value()"
                    >
                        {{ option.label }}
                    </option>
                </ng-template>
                @for (group of groups(); track group.label ?? group.options[0]?.value) {
                    @if (group.label !== null) {
                        <optgroup [label]="group.label">
                            @for (option of group.options; track option.value) {
                                <ng-container *ngTemplateOutlet="optionTemplate; context: { $implicit: option }" />
                            }
                        </optgroup>
                    } @else {
                        @for (option of group.options; track option.value) {
                            <ng-container *ngTemplateOutlet="optionTemplate; context: { $implicit: option }" />
                        }
                    }
                }
            </select>
            <span
                class="material-symbols-outlined pointer-events-none absolute right-gutter-sm top-[1.375rem] -translate-y-1/2 text-title-md leading-none text-on-surface-variant"
                aria-hidden="true"
                >expand_more</span
            >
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
export class SelectFieldComponent extends FieldBase {
    readonly options = input.required<readonly SelectOption[]>();

    // Agrupa opciones consecutivas con la misma región; sin `group` la lista queda plana como siempre.
    protected readonly groups = computed(() => {
        const groups: OptionGroup[] = [];
        for (const option of this.options()) {
            const label = option.group ?? null;
            const last = groups.at(-1);
            if (last?.label === label) {
                last.options.push(option);
            } else {
                groups.push({ label, options: [option] });
            }
        }
        return groups;
    });
}
