import {
    ChangeDetectionStrategy,
    Component,
    computed,
    type ElementRef,
    input,
    linkedSignal,
    model,
    output,
    viewChild,
} from "@angular/core";
import { INSTALLMENT_SHORTCUTS, MAX_INSTALLMENTS } from "./installment-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const BUTTON =
    "flex h-11 w-11 items-center justify-center rounded border font-label text-title-md transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60";
const PILL =
    "min-h-11 whitespace-nowrap rounded-full px-gutter-md font-label text-label-md transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60";

@Component({
    selector: "zx-installment-months-field",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-col gap-gutter-sm" },
    template: `
        <span class="font-label text-label-lg text-on-surface">{{ texts.installments }}</span>
        <div class="flex flex-wrap items-center gap-gutter-sm">
            <div class="inline-flex items-center gap-gutter-xs">
                <button
                    type="button"
                    [class]="
                        stepClasses + ' border-outline-variant bg-surface text-on-surface hover:bg-surface-container'
                    "
                    [attr.aria-label]="texts.decreaseInstallments"
                    [disabled]="disabled()"
                    (click)="set(value() - 1)"
                >
                    −
                </button>
                <input
                    #field
                    type="text"
                    inputmode="numeric"
                    autocomplete="off"
                    class="min-h-11 w-16 rounded border bg-surface-container-low text-center font-mono text-mono-md tabular-nums text-on-surface transition-colors duration-state-change focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                    [class]="invalid() ? 'border-error' : 'border-outline-variant'"
                    [id]="inputId()"
                    [attr.aria-label]="texts.installmentsInput"
                    [attr.aria-invalid]="invalid() ? 'true' : null"
                    [attr.aria-describedby]="invalid() ? inputId() + '-errors' : null"
                    [disabled]="disabled()"
                    [value]="text()"
                    (input)="onInput($event)"
                    (blur)="commit()"
                    (keydown)="onKeydown($event)"
                />
                <button
                    type="button"
                    [class]="stepClasses + ' border-primary bg-primary text-on-primary hover:opacity-95'"
                    [attr.aria-label]="texts.increaseInstallments"
                    [disabled]="disabled()"
                    (click)="set(value() + 1)"
                >
                    +
                </button>
            </div>
            <div class="flex flex-wrap items-center gap-gutter-xs" role="group" [attr.aria-label]="texts.shortcuts">
                @for (count of shortcuts; track count) {
                    <button
                        type="button"
                        [class]="pillClasses(count)"
                        [attr.aria-pressed]="value() === count ? 'true' : 'false'"
                        [disabled]="disabled()"
                        (click)="set(count)"
                    >
                        {{ texts.shortcut(count) }}
                    </button>
                }
            </div>
        </div>
        @if (invalid()) {
            <ul [id]="inputId() + '-errors'" class="zx-error-msg m-0 flex list-none flex-col gap-gutter-xs p-0">
                @for (message of messages(); track message) {
                    <li class="flex items-start gap-gutter-xs font-label text-label-md text-error">
                        <span class="material-symbols-outlined shrink-0 text-title-md" aria-hidden="true">error</span>
                        <span>{{ message }}</span>
                    </li>
                }
            </ul>
        }
        <ng-content />
    `,
})
export class InstallmentMonthsFieldComponent {
    readonly value = model.required<number>();
    readonly inputId = input.required<string>();
    readonly messages = input<readonly string[]>([]);
    readonly disabled = input(false);
    readonly touch = output();

    private readonly field = viewChild.required<ElementRef<HTMLInputElement>>("field");

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly shortcuts = INSTALLMENT_SHORTCUTS;
    protected readonly stepClasses = BUTTON;
    protected readonly invalid = computed(() => this.messages().length > 0);
    // Lo escrito puede quedar a medias (vacío o fuera de rango) sin llegar al valor.
    protected readonly text = linkedSignal(() => String(this.value()));

    focus(): void {
        this.field().nativeElement.focus();
    }

    protected pillClasses(count: number): string {
        return `${PILL} ${
            this.value() === count
                ? "bg-primary text-on-primary"
                : "border border-outline-variant bg-surface text-on-surface hover:bg-surface-container"
        }`;
    }

    protected set(candidate: number): void {
        const installments = Math.min(MAX_INSTALLMENTS, Math.max(1, candidate));
        this.text.set(String(installments));
        this.value.set(installments);
    }

    protected onInput(event: Event): void {
        const field = event.target as HTMLInputElement;
        const digits = field.value.replace(/\D/g, "").slice(0, 3);
        if (field.value !== digits) {
            field.value = digits;
        }
        this.text.set(digits);
        const typed = Number(digits);
        if (digits !== "" && typed >= 1 && typed <= MAX_INSTALLMENTS) {
            this.value.set(typed);
        }
    }

    protected commit(): void {
        this.text.set(String(this.value()));
        this.touch.emit();
    }

    protected onKeydown(event: KeyboardEvent): void {
        const delta = { ArrowUp: 1, ArrowDown: -1 }[event.key];
        if (delta !== undefined) {
            event.preventDefault();
            this.set(this.value() + delta);
        }
    }
}
