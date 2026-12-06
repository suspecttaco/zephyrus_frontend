import { CdkConnectedOverlay, type ConnectedPosition } from "@angular/cdk/overlay";
import {
    ChangeDetectionStrategy,
    Component,
    DOCUMENT,
    computed,
    effect,
    inject,
    input,
    model,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { waitForExit } from "../overlay/exit-animation";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

@Component({
    selector: "zx-popover",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CdkConnectedOverlay],
    template: `
        <ng-template
            cdkConnectedOverlay
            [cdkConnectedOverlayOrigin]="origin()"
            [cdkConnectedOverlayOpen]="rendered()"
            [cdkConnectedOverlayPositions]="positions()"
            [cdkConnectedOverlayViewportMargin]="16"
            [cdkConnectedOverlayPush]="true"
            [cdkConnectedOverlayHasBackdrop]="false"
            (attach)="onAttach()"
            (overlayOutsideClick)="onOutsideClick($event)"
            (overlayKeydown)="onKeydown($event)"
        >
            <div
                data-popover-panel
                tabindex="-1"
                role="dialog"
                class="bg-surface border border-outline-variant rounded shadow-lg p-gutter-sm focus:outline-none"
                [class.zx-surface-in]="!closing()"
                [class.zx-surface-out]="closing()"
                [attr.aria-label]="label()"
            >
                <ng-content />
            </div>
        </ng-template>
    `,
})
export class PopoverComponent {
    private readonly document = inject(DOCUMENT);

    readonly open = model(false);
    readonly origin = input.required<HTMLElement>();
    readonly label = input.required<string>();
    readonly align = input<"end" | "start">("end");
    readonly focusTarget = input<"panel" | "first">("panel");

    private readonly overlay = viewChild(CdkConnectedOverlay);
    protected readonly rendered = signal(false);
    protected readonly closing = signal(false);
    protected readonly positions = computed<ConnectedPosition[]>(() => {
        const edge = this.align();
        return [
            { originX: edge, originY: "bottom", overlayX: edge, overlayY: "top", offsetY: 8 },
            { originX: edge, originY: "top", overlayX: edge, overlayY: "bottom", offsetY: -8 },
        ];
    });

    constructor() {
        effect(() => {
            this.origin().setAttribute("aria-expanded", this.open() ? "true" : "false");
        });
        effect(() => {
            const wanted = this.open();
            untracked(() => {
                if (wanted) {
                    this.closing.set(false);
                    this.rendered.set(true);
                } else {
                    void this.hide();
                }
            });
        });
    }

    protected onAttach(): void {
        const panel = this.panel();
        if (!panel) {
            return;
        }
        const first = this.focusTarget() === "first" ? panel.querySelector<HTMLElement>(FOCUSABLE) : null;
        (first ?? panel).focus({ preventScroll: true });
    }

    protected onOutsideClick(event: MouseEvent): void {
        if (event.target instanceof Node && this.origin().contains(event.target)) {
            return;
        }
        this.open.set(false);
    }

    protected onKeydown(event: KeyboardEvent): void {
        if (event.key === "Escape") {
            event.preventDefault();
            this.open.set(false);
        }
    }

    private panel(): HTMLElement | null {
        return this.overlay()?.overlayRef.overlayElement.querySelector<HTMLElement>("[data-popover-panel]") ?? null;
    }

    private async hide(): Promise<void> {
        if (!this.rendered()) {
            return;
        }
        const panel = this.panel();
        const active = this.document.activeElement;
        if (!active || active === this.document.body || (panel?.contains(active) ?? false)) {
            this.origin().focus({ preventScroll: true });
        }
        this.closing.set(true);
        await waitForExit(panel);
        if (!this.open()) {
            this.rendered.set(false);
            this.closing.set(false);
        }
    }
}
