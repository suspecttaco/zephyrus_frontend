import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    afterNextRender,
    afterRenderEffect,
    inject,
    input,
    output,
    signal,
    viewChild,
    viewChildren,
} from "@angular/core";
import { SHELL_TEXTS } from "./shell-texts";

const OPTIONS = [
    { dark: false, label: SHELL_TEXTS.themeLight },
    { dark: true, label: SHELL_TEXTS.themeDark },
] as const;

@Component({
    selector: "zx-theme-choice",
    changeDetection: ChangeDetectionStrategy.OnPush,
    styleUrl: "./theme-choice.component.css",
    template: `
        <div #group class="zxtc" role="radiogroup" [attr.aria-label]="texts.themeMode">
            <span class="zxtc-track rounded-full border border-outline-variant bg-surface-container"></span>
            @if (thumb(); as box) {
                <span
                    class="zxtc-thumb rounded-full bg-surface shadow-sm"
                    data-testid="theme-thumb"
                    aria-hidden="true"
                    [style.width.px]="box.width"
                    [style.translate]="box.left + 'px'"
                ></span>
            }
            @for (option of options; track option.label) {
                <button
                    #radio
                    type="button"
                    role="radio"
                    class="zxtc-option font-label text-label-sm focus-visible:outline-none"
                    [class.text-on-surface]="dark() === option.dark"
                    [class.text-on-surface-variant]="dark() !== option.dark"
                    [attr.aria-checked]="dark() === option.dark ? 'true' : 'false'"
                    [tabindex]="dark() === option.dark ? 0 : -1"
                    (click)="choose.emit(option.dark)"
                    (keydown)="onKeydown($event)"
                >
                    <span class="rounded-full">{{ option.label }}</span>
                </button>
            }
        </div>
    `,
})
export class ThemeChoiceComponent {
    readonly dark = input.required<boolean>();
    readonly choose = output<boolean>();

    protected readonly texts = SHELL_TEXTS;
    protected readonly options = OPTIONS;
    protected readonly thumb = signal<{ left: number; width: number } | null>(null);
    private readonly group = viewChild.required<ElementRef<HTMLElement>>("group");
    private readonly radios = viewChildren<ElementRef<HTMLButtonElement>>("radio");
    private readonly width = signal(0);

    constructor() {
        const destroyed = inject(DestroyRef);
        // El panel proyecta este control antes de insertarlo: hasta que el overlay lo muestra no tiene medidas.
        afterNextRender(() => {
            if (typeof ResizeObserver === "undefined") {
                return;
            }
            const observer = new ResizeObserver(() => {
                this.width.set(this.group().nativeElement.offsetWidth);
            });
            observer.observe(this.group().nativeElement);
            destroyed.onDestroy(() => {
                observer.disconnect();
            });
        });
        // Las dos opciones miden distinto: el indicador copia la caja de la elegida.
        afterRenderEffect(() => {
            this.width();
            const selected = this.radios().at(this.dark() ? 1 : 0)?.nativeElement;
            // Sin caja no hay indicador: al reaparecer se coloca en su sitio, sin deslizarse desde cero.
            this.thumb.set(
                selected && selected.offsetWidth > 0
                    ? { left: selected.offsetLeft, width: selected.offsetWidth }
                    : null,
            );
        });
    }

    protected onKeydown(event: KeyboardEvent): void {
        const targets: Partial<Record<string, boolean>> = {
            ArrowLeft: !this.dark(),
            ArrowUp: !this.dark(),
            ArrowRight: !this.dark(),
            ArrowDown: !this.dark(),
            Home: false,
            End: true,
        };
        const dark = targets[event.key];
        if (dark === undefined) {
            return;
        }
        event.preventDefault();
        this.radios()[dark ? 1 : 0].nativeElement.focus();
        if (dark !== this.dark()) {
            this.choose.emit(dark);
        }
    }
}
