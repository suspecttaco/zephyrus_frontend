import { ChangeDetectionStrategy, Component } from "@angular/core";

const LINK =
    "inline-flex min-h-11 items-center rounded px-gutter-xs font-label text-label-md text-on-surface-variant underline underline-offset-4 " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

// Documentos estáticos de public/: navegación completa, sin pasar por el enrutador.
@Component({
    selector: "zx-legal-links",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <nav class="flex flex-wrap justify-center gap-x-gutter-md" aria-label="Documentos legales">
            <a class="${LINK}" href="/privacidad.html">Privacidad</a>
            <a class="${LINK}" href="/terminos.html">Condiciones</a>
        </nav>
    `,
})
export class LegalLinksComponent {}
