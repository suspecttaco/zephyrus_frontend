import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    input,
    linkedSignal,
    model,
    output,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import type { FormValueControl, ValidationError } from "@angular/forms/signals";
import { nextFieldId } from "../form-field/field-ids";

const BUTTON =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded border transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface " +
    "active:scale-[0.98] motion-reduce:active:scale-100 aria-disabled:cursor-not-allowed aria-disabled:border-outline-variant " +
    "aria-disabled:bg-surface-container aria-disabled:text-on-surface-variant aria-disabled:active:scale-100";
const DECREMENT = `${BUTTON} border-outline-variant bg-surface text-on-surface hover:bg-surface-container-low`;
const INCREMENT = `${BUTTON} border-primary bg-primary text-on-primary hover:bg-primary-container`;
const FIELD =
    "h-11 w-20 min-w-0 rounded border bg-surface px-gutter-sm text-center font-mono text-title-lg tabular-nums text-on-surface " +
    "hover:border-outline focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary " +
    "transition-colors duration-state-change disabled:cursor-not-allowed disabled:opacity-60";

@Component({
    selector: "zx-numeric-stepper",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-col gap-gutter-xs" },
    template: `
        <label [for]="inputId" class="font-label text-label-lg text-on-surface">{{ label() }}</label>
        <div class="flex items-center gap-gutter-sm">
            <button
                type="button"
                [class]="decrementClasses"
                [attr.aria-label]="decrementLabel()"
                [attr.aria-disabled]="atMinimum() ? 'true' : null"
                [disabled]="disabled()"
                (click)="stepBy(-step())"
            >
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">remove</span>
            </button>
            <input
                #control
                [id]="inputId"
                [class]="fieldClasses()"
                class="focus:z-10"
                [class.zx-field-shake]="shaking()"
                type="text"
                role="spinbutton"
                inputmode="numeric"
                autocomplete="off"
                [value]="text()"
                [disabled]="disabled()"
                [attr.aria-valuemin]="minValue()"
                [attr.aria-valuemax]="maxLimit()"
                [attr.aria-valuenow]="value()"
                [attr.aria-invalid]="showErrors() ? 'true' : null"
                [attr.aria-describedby]="describedBy()"
                (animationend)="shaking.set(false)"
                (input)="onInput($event)"
                (blur)="commit()"
                (keydown)="onKeydown($event)"
            />
            <button
                type="button"
                [class]="incrementClasses"
                [attr.aria-label]="incrementLabel()"
                [attr.aria-disabled]="atMaximum() ? 'true' : null"
                [disabled]="disabled()"
                (click)="stepBy(step())"
            >
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
            </button>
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
export class NumericStepperComponent implements FormValueControl<number> {
    readonly value = model(0);
    readonly label = input.required<string>();
    readonly hint = input<string>();
    // Se llaman `minValue`/`maxValue` porque Signal Forms escribe `min`/`max` en cualquier control que los declare.
    readonly minValue = input(0);
    readonly maxValue = input<number>();
    readonly step = input(1);
    readonly decrementLabel = input("Restar");
    readonly incrementLabel = input("Sumar");
    readonly errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
    readonly touched = input(false);
    readonly invalid = input(false);
    readonly disabled = input(false);
    readonly touch = output();

    private readonly control = viewChild.required<ElementRef<HTMLInputElement>>("control");

    protected readonly inputId = nextFieldId();
    protected readonly hintId = `${this.inputId}-hint`;
    protected readonly errorsId = `${this.inputId}-errors`;
    protected readonly decrementClasses = DECREMENT;
    protected readonly incrementClasses = INCREMENT;
    protected readonly text = linkedSignal(() => String(this.value()));
    protected readonly shaking = signal(false);
    protected readonly maxLimit = computed(() => this.maxValue() ?? null);
    protected readonly atMinimum = computed(() => this.value() <= this.minValue());
    protected readonly atMaximum = computed(() => {
        const max = this.maxValue();
        return max !== undefined && this.value() >= max;
    });
    protected readonly messages = computed(() => [
        ...new Set(this.errors().flatMap((error) => (error.message ? [error.message] : []))),
    ]);
    protected readonly messageKey = computed(() => this.messages().join("\u0000"));
    protected readonly showErrors = computed(() => this.invalid() && this.touched() && this.messages().length > 0);
    protected readonly fieldClasses = computed(
        () => `${FIELD} ${this.showErrors() ? "border-error" : "border-outline-variant"}`,
    );
    protected readonly describedBy = computed(() => {
        const ids = [this.hint() ? this.hintId : null, this.showErrors() ? this.errorsId : null].filter(
            (id) => id !== null,
        );
        return ids.length > 0 ? ids.join(" ") : null;
    });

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

    protected stepBy(delta: number): void {
        if (this.disabled()) {
            return;
        }
        this.setValue(this.value() + delta);
    }

    protected onInput(event: Event): void {
        const field = event.target as HTMLInputElement;
        const digits = field.value.replace(/\D/g, "").slice(0, 9);
        if (field.value !== digits) {
            field.value = digits;
        }
        this.text.set(digits);
        if (digits === "") {
            return;
        }
        const typed = Number(digits);
        if (this.inRange(typed)) {
            this.value.set(typed);
        }
    }

    protected commit(): void {
        const digits = this.text();
        if (digits === "" || !/^\d+$/.test(digits)) {
            this.text.set(String(this.value()));
        } else {
            this.setValue(Number(digits));
            this.text.set(String(this.value()));
        }
        this.touch.emit();
    }

    protected onKeydown(event: KeyboardEvent): void {
        const max = this.maxValue();
        const target: Record<string, number | undefined> = {
            ArrowUp: this.value() + this.step(),
            ArrowDown: this.value() - this.step(),
            Home: this.minValue(),
            End: max,
        };
        const next = target[event.key];
        if (!(event.key in target) || this.disabled()) {
            return;
        }
        event.preventDefault();
        if (next !== undefined) {
            this.setValue(next);
        }
    }

    private inRange(candidate: number): boolean {
        const max = this.maxValue();
        return candidate >= this.minValue() && (max === undefined || candidate <= max);
    }

    private setValue(candidate: number): void {
        const max = this.maxValue();
        const clamped = Math.max(this.minValue(), max === undefined ? candidate : Math.min(max, candidate));
        if (clamped !== this.value()) {
            this.value.set(clamped);
        }
        this.text.set(String(this.value()));
    }
}
