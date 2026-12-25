import { ChangeDetectionStrategy, Component } from "@angular/core";

// Los <select> sueltos (filtros, rol) necesitan el mismo indicador separado del borde que `zx-select-field`.
@Component({
    selector: "zx-select-shell",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "relative flex min-w-0" },
    template: `
        <ng-content />
        <span
            class="material-symbols-outlined pointer-events-none absolute right-gutter-sm top-1/2 -translate-y-1/2 text-title-md leading-none text-on-surface-variant"
            aria-hidden="true"
            >expand_more</span
        >
    `,
})
export class SelectShellComponent {}
