import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, input, model, viewChildren } from "@angular/core";
import { MoneyPipe, ValueFlashDirective } from "@app/shared";

export interface ScopeOption {
    value: string;
    label: string;
    amountInCents: number;
}

const CARD =
    "flex min-h-11 w-full items-center justify-between gap-gutter-md rounded border px-gutter-md py-gutter-sm text-left transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";
const SELECTED = "border-primary bg-surface-container-low";
const IDLE = "border-outline-variant bg-surface hover:border-outline hover:bg-surface-container-low";

@Component({
    selector: "zx-bulk-collect-scope",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, ValueFlashDirective],
    host: { class: "flex flex-col gap-gutter-xs" },
    template: `
        <span id="bulk-scope-label" class="font-label text-label-md text-on-surface">{{ label() }}</span>
        <div role="radiogroup" class="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2" aria-labelledby="bulk-scope-label">
            @for (option of options(); track option.value) {
                <button
                    #radio
                    type="button"
                    role="radio"
                    [class]="classes(option)"
                    [attr.aria-checked]="option.value === value() ? 'true' : 'false'"
                    [tabindex]="option.value === value() ? 0 : -1"
                    (click)="value.set(option.value)"
                    (keydown)="onKeydown($event, $index)"
                >
                    <span class="min-w-0 font-title text-title-md text-on-surface [overflow-wrap:anywhere]">{{
                        option.label
                    }}</span>
                    <span
                        class="shrink-0 rounded-sm font-mono text-mono-md tabular-nums text-on-surface"
                        [zxValueFlash]="option.amountInCents"
                        >{{ option.amountInCents | zxMoney }}</span
                    >
                </button>
            }
        </div>
    `,
})
export class BulkCollectScopeComponent {
    readonly label = input.required<string>();
    readonly options = input.required<readonly ScopeOption[]>();
    readonly value = model("");

    private readonly radios = viewChildren<ElementRef<HTMLButtonElement>>("radio");

    protected classes(option: ScopeOption): string {
        return `${CARD} ${option.value === this.value() ? SELECTED : IDLE}`;
    }

    protected onKeydown(event: KeyboardEvent, index: number): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) {
            return;
        }
        event.preventDefault();
        const all = this.options();
        const next = (index + step + all.length) % all.length;
        this.value.set(all[next].value);
        this.radios()[next].nativeElement.focus();
    }
}
