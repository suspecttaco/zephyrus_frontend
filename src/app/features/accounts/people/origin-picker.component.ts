import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, input, model, viewChildren } from "@angular/core";
import { ORIGIN_PARAMS, type OriginParam } from "./people-model";
import { PEOPLE_TEXTS } from "./people-texts";

const CARD =
    "flex w-full items-start gap-gutter-sm rounded-md p-gutter-sm text-left transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 " +
    "disabled:cursor-not-allowed disabled:opacity-60";
const SELECTED = "border-2 border-primary bg-primary-container/30";
const IDLE = "border border-outline-variant bg-surface hover:bg-surface-container-low";

@Component({
    selector: "zx-origin-picker",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-col gap-gutter-xs" },
    template: `
        <span id="origin-picker-label" class="font-label text-label-md text-on-surface">{{ texts.originLabel }}</span>
        <div
            role="radiogroup"
            class="grid grid-cols-1 gap-gutter-xs sm:grid-cols-2"
            aria-labelledby="origin-picker-label"
        >
            @for (origin of origins; track origin) {
                <button
                    #radio
                    type="button"
                    role="radio"
                    [class]="cardClasses(origin)"
                    [attr.data-testid]="'origin-' + origin"
                    [attr.aria-checked]="origin === value() ? 'true' : 'false'"
                    [tabindex]="origin === value() ? 0 : -1"
                    [disabled]="disabled()"
                    (click)="select(origin)"
                    (keydown)="onKeydown($event, origin)"
                >
                    <span
                        class="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-surface-container"
                        [class]="origin === value() ? 'text-primary' : 'text-on-surface-variant'"
                        aria-hidden="true"
                    >
                        <span class="material-symbols-outlined text-[18px]">{{ texts.origins[origin].icon }}</span>
                    </span>
                    <span class="flex min-w-0 flex-col">
                        <span class="font-label text-label-lg text-on-surface">{{ texts.origins[origin].label }}</span>
                        <span class="font-label text-label-sm text-on-surface-variant">{{
                            texts.origins[origin].help
                        }}</span>
                    </span>
                </button>
            }
        </div>
    `,
})
export class OriginPickerComponent {
    readonly value = model<OriginParam>("gasto");
    readonly disabled = input(false);

    private readonly radios = viewChildren<ElementRef<HTMLButtonElement>>("radio");

    protected readonly texts = PEOPLE_TEXTS.form;
    protected readonly origins = ORIGIN_PARAMS;

    protected cardClasses(origin: OriginParam): string {
        return `${CARD} ${origin === this.value() ? SELECTED : IDLE}`;
    }

    protected select(origin: OriginParam): void {
        if (!this.disabled()) {
            this.value.set(origin);
        }
    }

    protected onKeydown(event: KeyboardEvent, current: OriginParam): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined || this.disabled()) {
            return;
        }
        event.preventDefault();
        const index = (this.origins.indexOf(current) + step + this.origins.length) % this.origins.length;
        this.value.set(this.origins[index]);
        this.radios()[index].nativeElement.focus();
    }
}
