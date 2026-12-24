import type { ElementRef } from "@angular/core";
import { Directive, computed, effect, input, model, output, signal, untracked, viewChild } from "@angular/core";
import type { FormValueControl, ValidationError } from "@angular/forms/signals";
import { nextFieldId } from "./field-ids";

export const INPUT_CLASSES =
    "w-full min-h-11 px-gutter-md py-gutter-sm rounded border bg-(--zx-field-bg,var(--zx-surface)) text-on-surface font-body text-body-md " +
    "hover:border-outline focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary " +
    "transition-colors duration-state-change disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:border-outline-variant";

@Directive({ host: { class: "flex flex-col gap-gutter-xs" } })
export abstract class FieldBase implements FormValueControl<string> {
    readonly value = model("");
    readonly label = input.required<string>();
    readonly hint = input<string>();
    readonly placeholder = input<string>();
    readonly errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
    readonly touched = input(false);
    readonly invalid = input(false);
    readonly disabled = input(false);
    readonly touch = output();

    protected readonly control = viewChild.required<ElementRef<HTMLInputElement>>("control");

    protected readonly inputId = nextFieldId();
    protected readonly hintId = `${this.inputId}-hint`;
    protected readonly errorsId = `${this.inputId}-errors`;

    protected readonly messages = computed(() => {
        const texts = this.errors().flatMap((error) => (error.message ? [error.message] : []));
        return [...new Set(texts)];
    });
    protected readonly messageKey = computed(() => this.messages().join("\u0000"));
    protected readonly showErrors = computed(() => this.invalid() && this.touched() && this.messages().length > 0);
    protected readonly shaking = signal(false);
    protected readonly describedBy = computed(() => {
        const ids = [this.hint() ? this.hintId : null, this.showErrors() ? this.errorsId : null].filter(
            (id) => id !== null,
        );
        return ids.length > 0 ? ids.join(" ") : null;
    });
    protected readonly inputClasses = computed(
        () => `${INPUT_CLASSES} ${this.showErrors() ? "border-error" : "border-outline-variant"}`,
    );

    private shownKey: string | null = null;

    constructor() {
        effect(() => {
            const key = this.showErrors() ? this.messageKey() : null;
            untracked(() => {
                if (key !== null && key !== this.shownKey) {
                    this.shaking.set(true);
                }
                this.shownKey = key;
            });
        });
    }

    focus(options?: FocusOptions): void {
        this.control().nativeElement.focus(options);
    }

    protected onInput(event: Event): void {
        this.value.set((event.target as HTMLInputElement).value);
    }
}
