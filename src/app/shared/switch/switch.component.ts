import { ChangeDetectionStrategy, Component, input, model } from "@angular/core";
import { nextFieldId } from "../form-field/field-ids";

@Component({
    selector: "zx-switch",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex min-h-11 items-center justify-between gap-gutter-md" },
    template: `
        <span class="flex min-w-0 flex-col">
            <span [id]="labelId" class="font-label text-label-lg text-on-surface">{{ label() }}</span>
            @if (hint(); as text) {
                <span [id]="hintId" class="font-label text-label-md text-on-surface-variant">{{ text }}</span>
            }
        </span>
        <button
            type="button"
            role="switch"
            class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60"
            [attr.aria-checked]="checked() ? 'true' : 'false'"
            [attr.aria-labelledby]="labelId"
            [attr.aria-describedby]="hint() ? hintId : null"
            [disabled]="disabled()"
            (click)="checked.set(!checked())"
        >
            <span
                class="inline-flex h-6 w-11 items-center rounded-full p-1 transition-colors duration-state-change"
                [class.bg-primary]="checked()"
                [class.bg-outline-variant]="!checked()"
                aria-hidden="true"
            >
                <span
                    class="h-4 w-4 rounded-full transition-transform duration-state-change"
                    [class.bg-on-primary]="checked()"
                    [class.bg-surface]="!checked()"
                    [class.translate-x-5]="checked()"
                ></span>
            </span>
        </button>
    `,
})
export class SwitchComponent {
    readonly checked = model(false);
    readonly label = input.required<string>();
    readonly hint = input<string>();
    readonly disabled = input(false);

    private readonly id = nextFieldId();
    protected readonly labelId = `${this.id}-label`;
    protected readonly hintId = `${this.id}-hint`;
}
