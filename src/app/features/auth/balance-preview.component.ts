import { ChangeDetectionStrategy, Component } from "@angular/core";
import { BrandMarkComponent } from "@app/shared/brand/brand-mark.component";

// Muestra ilustrativa de la portada: cifras fijas, sin sesión ni peticiones.
@Component({
    selector: "zx-balance-preview",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BrandMarkComponent],
    host: { class: "block rounded-lg border border-outline-variant bg-surface" },
    styleUrl: "./balance-preview.component.css",
    template: `
        <div class="row">
            <div class="name">
                <zx-brand-mark [size]="20" />
                <span class="font-label text-label-md text-on-surface">Balanza del mes · Casa Centro</span>
            </div>
            <span class="chip font-mono text-label-sm tabular-nums bg-primary-container text-on-primary-container"
                >A favor +$1,450.00</span
            >
        </div>
        <div class="bar bg-surface-container" role="img" aria-label="Tu aportación: 58%. Contraparte: 42%">
            <span class="fill zx-bar-fill">
                <span class="own bg-primary" title="Tu aportación: 58%"></span>
                <span class="other bg-secondary" title="Contraparte: 42%"></span>
            </span>
        </div>
        <div class="row text-on-surface-variant">
            <span class="legend font-mono text-label-sm tabular-nums">
                <span class="dot bg-primary" aria-hidden="true"></span>
                Tu parte: $5,800.00
            </span>
            <span class="legend font-mono text-label-sm tabular-nums">
                <span class="dot bg-secondary" aria-hidden="true"></span>
                Grupo: $4,350.00
            </span>
        </div>
    `,
})
export class BalancePreviewComponent {}
