import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    DOCUMENT,
    computed,
    inject,
    input,
    signal,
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
        "[style.height]": "tallHeight()",
        "[class.zx-surface-in]": "!session().mobile() && !session().closing()",
        "[class.zx-surface-out]": "!session().mobile() && session().closing()",
        "[class.zx-sheet-panel]": "session().mobile() && !session().closing()",
        "[class.zx-sheet-out]": "session().mobile() && session().closing()",
    },
    template: `
        <header
            class="flex shrink-0 items-start justify-between gap-gutter-md border-b border-outline-variant px-gutter-md py-gutter-md sm:px-gutter-lg"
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
            <button
                zxIconButton
                type="button"
                class="rounded-full text-on-surface-variant! hover:text-on-surface!"
                [label]="texts.closeModal"
                (click)="session().requestClose()"
            >
                <span class="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
            </button>
        </header>
        <div class="min-h-0 flex-1 overflow-y-auto px-gutter-md py-gutter-md sm:px-gutter-lg sm:py-gutter-lg">
            <ng-content />
        </div>
        <footer class="shrink-0 border-t border-outline-variant px-gutter-md py-gutter-md empty:hidden sm:px-gutter-lg">
            <ng-content select="[zxModalFooter]" />
        </footer>
    `,
})
export class ModalFrameComponent {
    readonly session = input.required<ModalSession>();
    readonly title = input.required<string>();
    readonly subtitle = input<string>();

    protected readonly texts = SHARED_TEXTS;
    // Con el teclado virtual abierto el área visible es menor que dvh; el cuerpo desplaza y el pie queda a la vista.
    private readonly visible = signal<number | null>(null);

    protected readonly classes = computed(() =>
        this.session().mobile()
            ? "flex w-full flex-col overflow-hidden rounded-t-lg border border-b-0 border-outline-variant bg-surface shadow-lg pb-[env(safe-area-inset-bottom)]"
            : "flex w-full flex-col overflow-hidden rounded-lg border border-outline-variant bg-surface shadow-lg",
    );
    protected readonly height = computed(() => {
        if (!this.session().mobile()) {
            return "calc(100dvh - 2rem)";
        }
        const visible = this.visible();
        return visible === null ? "92dvh" : `min(92dvh, ${String(visible - SHEET_GAP_PX)}px)`;
    });
    protected readonly tallHeight = computed(() =>
        this.session().mobile() && this.session().tall ? this.height() : null,
    );

    constructor() {
        const viewport = inject(DOCUMENT).defaultView?.visualViewport;
        if (viewport) {
            const sync = () => {
                this.visible.set(viewport.height);
            };
            sync();
            viewport.addEventListener("resize", sync);
            inject(DestroyRef).onDestroy(() => {
                viewport.removeEventListener("resize", sync);
            });
        }
    }
}
