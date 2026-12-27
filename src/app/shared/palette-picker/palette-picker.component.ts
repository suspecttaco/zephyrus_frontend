import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, output, viewChildren } from "@angular/core";
import type { Palette } from "@app/core/theme";
import { ValueFlashDirective } from "../motion/value-flash.directive";
import { PALETTE_OPTIONS, PALETTE_TEXTS } from "./palette-picker-texts";

@Component({
    selector: "zx-palette-picker",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ValueFlashDirective],
    styleUrl: "./palette-picker.component.css",
    template: `
        @if (variant() === "compact") {
            <div class="min-w-0">
                <span class="block font-label text-label-sm text-on-surface-variant">{{ texts.menuLabel }}</span>
                <span
                    class="block truncate font-label text-label-sm text-on-surface"
                    data-testid="palette-name"
                    [zxValueFlash]="name()"
                    >{{ name() }}</span
                >
            </div>
            <div class="zxpp-dots" role="radiogroup" [attr.aria-label]="texts.menuGroup">
                @for (option of options; track option.key; let index = $index) {
                    <button
                        #radio
                        type="button"
                        role="radio"
                        class="zxpp-hit"
                        [attr.data-palette-option]="option.key"
                        [attr.aria-checked]="selected() === option.key ? true : false"
                        [attr.aria-label]="option.name"
                        [attr.title]="option.name"
                        [tabindex]="selected() === option.key ? 0 : -1"
                        (click)="pick(option.key)"
                        (keydown)="onKeydown($event, index)"
                    >
                        <span class="zxpp-dot" aria-hidden="true">
                            <span [style.background-color]="swatch(option.key, 1)"></span>
                            <span [style.background-color]="swatch(option.key, 2)"></span>
                        </span>
                    </button>
                }
            </div>
        } @else {
            <div class="zxpp-head">
                <span class="font-label text-label-lg text-on-surface">{{ texts.title }}</span>
                <span class="font-label text-label-md text-on-surface-variant">{{ texts.hint }}</span>
            </div>
            <div class="zxpp-grid" role="radiogroup" [attr.aria-label]="texts.cardsGroup">
                @for (option of options; track option.key; let index = $index) {
                    <button
                        #radio
                        type="button"
                        role="radio"
                        class="zxpp-card"
                        [attr.data-palette-option]="option.key"
                        [attr.aria-checked]="selected() === option.key ? true : false"
                        [tabindex]="selected() === option.key ? 0 : -1"
                        (click)="pick(option.key)"
                        (keydown)="onKeydown($event, index)"
                    >
                        <span class="zxpp-body">
                            <span class="zxpp-pair" aria-hidden="true">
                                <span [style.background-color]="swatch(option.key, 1)"></span>
                                <span [style.background-color]="swatch(option.key, 2)"></span>
                            </span>
                            <span class="min-w-0">
                                <span class="block truncate font-label text-label-lg text-on-surface">{{
                                    option.name
                                }}</span>
                                <span class="block truncate font-label text-label-sm text-on-surface-variant">{{
                                    option.description
                                }}</span>
                            </span>
                        </span>
                        <span class="zxpp-check material-symbols-outlined text-primary" aria-hidden="true"
                            >check_circle</span
                        >
                    </button>
                }
            </div>
        }
    `,
})
export class PalettePickerComponent {
    readonly variant = input.required<"compact" | "cards">();
    readonly selected = input.required<Palette>();
    readonly choose = output<Palette>();

    protected readonly texts = PALETTE_TEXTS;
    protected readonly options = PALETTE_OPTIONS;
    protected readonly name = computed(() => PALETTE_OPTIONS.find((option) => option.key === this.selected())?.name);
    private readonly radios = viewChildren<ElementRef<HTMLButtonElement>>("radio");

    protected swatch(palette: Palette, side: 1 | 2): string {
        return `var(--zx-swatch-${palette}-${String(side)})`;
    }

    protected pick(palette: Palette): void {
        if (palette !== this.selected()) {
            this.choose.emit(palette);
        }
    }

    protected onKeydown(event: KeyboardEvent, index: number): void {
        const last = PALETTE_OPTIONS.length - 1;
        const next = index === last ? 0 : index + 1;
        const previous = index === 0 ? last : index - 1;
        const targets: Partial<Record<string, number>> = {
            ArrowRight: next,
            ArrowDown: next,
            ArrowLeft: previous,
            ArrowUp: previous,
            Home: 0,
            End: last,
        };
        const target = targets[event.key];
        if (target === undefined) {
            return;
        }
        event.preventDefault();
        this.radios()[target].nativeElement.focus();
        this.pick(PALETTE_OPTIONS[target].key);
    }
}
