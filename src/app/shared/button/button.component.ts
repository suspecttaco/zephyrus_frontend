import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input } from "@angular/core";

export type ButtonVariant = "primary" | "secondary" | "destructive";

const BASE =
    "min-h-11 inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded font-label text-label-lg " +
    "transition-[color,background-color,border-color,opacity] duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " +
    "focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed " +
    "active:scale-[0.98] motion-reduce:active:scale-100";

const VARIANTS: Record<ButtonVariant, string> = {
    primary:
        "bg-primary text-on-primary hover:opacity-95 disabled:bg-surface-container disabled:text-on-surface-variant",
    secondary:
        "bg-surface text-on-surface border border-outline-variant hover:bg-surface-container-low disabled:bg-surface-container disabled:text-on-surface-variant",
    destructive:
        "bg-error text-on-error hover:opacity-90 disabled:bg-surface-container disabled:text-on-surface-variant disabled:opacity-100",
};

// Sin aspecto propio: el que lo usa pone la forma y el color del mockup.
const BARE =
    "inline-flex items-center justify-center gap-gutter-xs transition-[color,background-color,border-color,opacity] duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 " +
    "aria-disabled:cursor-not-allowed aria-disabled:active:scale-100";

const INACTIVE = "bg-surface-container text-on-surface-variant cursor-not-allowed border border-outline-variant";

export function buttonClasses(variant: ButtonVariant = "primary"): string {
    return `${BASE} ${VARIANTS[variant]}`;
}

@Component({
    // El spec fija el selector de atributo button[zxButton] para conservar el elemento nativo.
    // eslint-disable-next-line @angular-eslint/component-selector
    selector: "button[zxButton]",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        "[class]": "classes()",
        "[attr.aria-busy]": "loading() ? 'true' : null",
        "[attr.aria-disabled]": "inert() ? 'true' : null",
    },
    template: `
        @if (loading()) {
            <span
                class="material-symbols-outlined text-title-md animate-spin motion-reduce:animate-none"
                aria-hidden="true"
                >progress_activity</span
            >
            <span>{{ loadingLabel() }}</span>
        } @else {
            <ng-content />
        }
    `,
})
export class ButtonComponent {
    readonly variant = input<ButtonVariant>("primary");
    readonly loading = input(false);
    readonly loadingLabel = input<string>();
    readonly blocked = input(false);
    readonly bare = input(false);

    protected readonly inert = computed(() => this.loading() || this.blocked());
    protected readonly classes = computed(() => {
        const busy = this.loading() ? " pointer-events-none" : "";
        if (this.bare()) {
            return `${BARE}${busy}`;
        }
        return this.blocked() && !this.loading() ? `${BASE} ${INACTIVE}` : `${BASE} ${VARIANTS[this.variant()]}${busy}`;
    });

    constructor() {
        inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
            "click",
            (event) => {
                if (this.inert()) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                }
            },
            true,
        );
    }
}
