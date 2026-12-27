import { ChangeDetectionStrategy, Component, input } from "@angular/core";

@Component({
    selector: "zx-brand-mark",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { "[class.inverted]": "inverted()" },
    template: `
        <svg
            viewBox="0 0 64 64"
            [attr.width]="size()"
            [attr.height]="size()"
            fill="none"
            aria-hidden="true"
            focusable="false"
        >
            <path class="top" d="M10 12H48L16 44H10V12Z" />
            <path class="bottom" d="M54 52H16L48 20H54V52Z" />
        </svg>
    `,
    // Colores fijos del manual: los tokens oscuros de primario y secundario no son los de la versión invertida.
    styles: `
        :host {
            display: inline-flex;
            flex: none;
        }
        .top {
            fill: #143d2b;
        }
        .bottom {
            fill: #b45309;
        }
        :host.inverted .top,
        :host-context([data-theme="dark"]) .top {
            fill: #ffffff;
        }
        :host.inverted .bottom,
        :host-context([data-theme="dark"]) .bottom {
            fill: #fbbf24;
        }
    `,
})
export class BrandMarkComponent {
    readonly size = input.required<number>();
    readonly inverted = input(false);
}
