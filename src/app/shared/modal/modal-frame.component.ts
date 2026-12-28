import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    DOCUMENT,
    computed,
    ElementRef,
    inject,
    input,
    signal,
    viewChild,
} from "@angular/core";
import { IconButtonComponent } from "../button/icon-button.component";
import { SHARED_TEXTS } from "../texts";
import type { ModalSession } from "./modal-session";

const SHEET_GAP_PX = 8;

@Component({
    selector: "zx-modal-frame",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [IconButtonComponent],
    host: {
        "[class]": "classes()",
        "[style.max-height]": "height()",
        "[style.height]": "sheetHeight()",
        "[class.zx-surface-in]": "!session().mobile() && !session().closing()",
        "[class.zx-surface-out]": "!session().mobile() && session().closing()",
        "[class.zx-sheet-panel]": "session().mobile() && !session().closing()",
        "[class.zx-sheet-fit]": "session().mobile()",
        "[class.zx-sheet-out]": "session().mobile() && session().closing()",
    },
    template: `
        <header
            #head
            class="flex shrink-0 justify-between gap-gutter-md border-b border-outline-variant px-gutter-md py-gutter-md sm:px-gutter-lg"
            [class]="stacked() ? 'flex-col sm:flex-row sm:items-center' : 'items-start'"
        >
            <div class="flex min-w-0 flex-col gap-gutter-xs">
                <h2
                    [id]="session().titleId"
                    class="font-headline text-headline-md text-on-surface text-balance [overflow-wrap:anywhere]"
                >
                    {{ title() }}
                </h2>
                @if (subtitle(); as text) {
                    <p [id]="session().descriptionId" class="text-body-md text-on-surface-variant text-pretty">
                        {{ text }}
                    </p>
                }
            </div>
            <div class="flex shrink-0 flex-wrap items-center gap-gutter-xs">
                <ng-content select="[zxModalActions]" />
                <button
                    zxIconButton
                    type="button"
                    class="rounded-full border-0! bg-transparent! text-on-surface-variant! hover:bg-surface-container! hover:text-on-surface!"
                    [class]="session().mobile() ? '' : 'h-10! w-10!'"
                    [label]="texts.closeModal"
                    (click)="session().requestClose()"
                >
                    <span class="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
                </button>
            </div>
        </header>
        <div #body class="min-h-0 flex-1 overflow-y-auto" [class]="bodyClasses()">
            <div #inner><ng-content /></div>
        </div>
        <footer
            #foot
            class="shrink-0 px-gutter-md empty:hidden sm:px-gutter-lg"
            [class]="insetFooter() ? 'pb-gutter-md sm:pb-gutter-lg' : 'border-t border-outline-variant py-gutter-md'"
        >
            <ng-content select="[zxModalFooter]" />
        </footer>
    `,
})
export class ModalFrameComponent {
    readonly session = input.required<ModalSession>();
    readonly title = input.required<string>();
    readonly subtitle = input<string>();
    // Cabecera con acciones: por debajo de 640 px van bajo el título.
    readonly stacked = input(false);
    // Cuerpo sin relleno, para franjas y filas a sangre.
    readonly flush = input(false);
    // Los mockups de contacto, deudas, préstamo, inversión y presupuesto rotulan los campos en `label-md`.
    readonly compactLabels = input(false);
    // La raya del pie no llega a los bordes: la dibuja el contenido del pie.
    readonly insetFooter = input(false);

    protected readonly texts = SHARED_TEXTS;
    // Con el teclado virtual abierto el área visible es menor que dvh; el cuerpo desplaza y el pie queda a la vista.
    private readonly visible = signal<number | null>(null);

    protected readonly classes = computed(() =>
        this.session().mobile()
            ? "flex w-full flex-col overflow-hidden [--zx-field-bg:var(--zx-surface-container-low)] rounded-t-lg border border-b-0 border-outline-variant bg-surface shadow-lg pb-[env(safe-area-inset-bottom)]"
            : "flex w-full flex-col overflow-hidden [--zx-field-bg:var(--zx-surface-container-low)] rounded-lg border border-outline-variant bg-surface shadow-lg",
    );
    protected readonly bodyClasses = computed(() => {
        const vertical = this.insetFooter()
            ? "py-gutter-md sm:pt-gutter-lg sm:pb-gutter-md"
            : "py-gutter-md sm:py-gutter-lg";
        const padding = this.flush() ? "" : `px-gutter-md ${vertical} sm:px-gutter-lg`;
        return this.compactLabels() ? `${padding} [&_[data-field-label]]:text-label-md` : padding;
    });
    protected readonly height = computed(() => {
        if (!this.session().mobile()) {
            return "calc(100dvh - 2rem)";
        }
        const visible = this.visible();
        return visible === null ? "92dvh" : `min(92dvh, ${String(visible - SHEET_GAP_PX)}px)`;
    });
    private readonly viewportHeight = signal(0);
    // Alto natural de la hoja (cabecera, contenido y pie); la hoja se ajusta a él hasta el tope y anima el cambio.
    private readonly natural = signal<number | null>(null);
    private readonly head = viewChild.required<ElementRef<HTMLElement>>("head");
    private readonly body = viewChild.required<ElementRef<HTMLElement>>("body");
    private readonly inner = viewChild.required<ElementRef<HTMLElement>>("inner");
    private readonly foot = viewChild.required<ElementRef<HTMLElement>>("foot");
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

    protected readonly sheetHeight = computed(() => {
        const natural = this.natural();
        if (!this.session().mobile() || natural === null) {
            return null;
        }
        const visible = this.visible();
        const cap = Math.min(this.viewportHeight() * 0.92, visible === null ? Infinity : visible - SHEET_GAP_PX);
        return `${String(Math.min(natural, cap))}px`;
    });

    private readonly destroyRef = inject(DestroyRef);

    constructor() {
        const view = inject(DOCUMENT).defaultView;
        this.viewportHeight.set(view?.innerHeight ?? 0);
        const viewport = view?.visualViewport;
        if (viewport) {
            const sync = () => {
                this.visible.set(viewport.height);
            };
            sync();
            viewport.addEventListener("resize", sync);
            this.destroyRef.onDestroy(() => {
                viewport.removeEventListener("resize", sync);
            });
        }
        afterNextRender(() => {
            if (typeof ResizeObserver === "undefined") {
                return;
            }
            const measure = () => {
                const frame = getComputedStyle(this.host.nativeElement);
                const body = getComputedStyle(this.body().nativeElement);
                const total =
                    this.head().nativeElement.offsetHeight +
                    this.foot().nativeElement.offsetHeight +
                    this.inner().nativeElement.offsetHeight +
                    (parseFloat(body.paddingTop) || 0) +
                    (parseFloat(body.paddingBottom) || 0) +
                    (parseFloat(frame.borderTopWidth) || 0) +
                    (parseFloat(frame.paddingBottom) || 0);
                this.natural.set(Math.ceil(total));
                this.viewportHeight.set(view?.innerHeight ?? 0);
            };
            const observer = new ResizeObserver(measure);
            for (const part of [this.head(), this.inner(), this.foot()]) {
                observer.observe(part.nativeElement);
            }
            measure();
            this.destroyRef.onDestroy(() => {
                observer.disconnect();
            });
        });
    }
}
