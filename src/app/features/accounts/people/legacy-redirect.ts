import { inject } from "@angular/core";
import { Router, UrlSegment, type UrlTree } from "@angular/router";

// Un `redirectTo` de cadena perdería la salida `modal`; se reescribe solo el primer segmento y el árbol conserva ruta, consulta, fragmento y salidas auxiliares.
export function legacyContactsRedirect(): UrlTree {
    const router = inject(Router);
    const source = router.currentNavigation()?.extractedUrl ?? router.parseUrl(router.url);
    const tree = router.parseUrl(router.serializeUrl(source));
    const primary = tree.root.children["primary"] as (typeof tree.root.children)[string] | undefined;
    const first = primary?.segments.at(0);
    if (primary && first?.path === "personas") {
        primary.segments[0] = new UrlSegment("contactos", first.parameters);
    }
    return tree;
}
