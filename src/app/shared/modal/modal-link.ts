import { inject } from "@angular/core";
import { Router, type ActivatedRouteSnapshot, type CanActivateFn, type UrlTree } from "@angular/router";

export type ModalSegment = string | Record<string, string>;

// Se usa con `[relativeTo]="null"`: sin eso el enlace cuelga la salida auxiliar de la ruta que lo contiene y no de la raíz.
export function modalLink(...segments: ModalSegment[]): [{ outlets: { modal: ModalSegment[] } }] {
    return [{ outlets: { modal: segments } }];
}

// Parámetros de matriz de un segmento de la salida auxiliar: `;de=a;monto=100`. Los ausentes se omiten.
export function matrixParams(params: Record<string, string | null | undefined>): string {
    return Object.entries(params)
        .filter((entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== null)
        .map(([key, value]) => `;${key}=${encodeURIComponent(value)}`)
        .join("");
}

export interface LegacyModalTarget {
    primary: string;
    modal: string;
}

// Enlaces anteriores a los modales: abren el modal sobre un fondo razonable en lugar de una página aparte.
// `dropQuery` quita los parámetros que ya solo servían para elegir ese fondo y `addQuery` los traduce a la query del fondo.
export function redirectToModal(
    build: (route: ActivatedRouteSnapshot) => LegacyModalTarget,
    dropQuery: readonly string[] = [],
    addQuery?: (route: ActivatedRouteSnapshot) => Record<string, string>,
): CanActivateFn {
    return (route): UrlTree => {
        const target = build(route);
        const tree = inject(Router).parseUrl(`${target.primary}(modal:${target.modal})`);
        tree.queryParams = {
            ...Object.fromEntries(Object.entries(route.queryParams).filter(([key]) => !dropQuery.includes(key))),
            ...addQuery?.(route),
        };
        return tree;
    };
}
