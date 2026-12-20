import { inject } from "@angular/core";
import { Router, type ActivatedRouteSnapshot, type CanActivateFn, type UrlTree } from "@angular/router";

export type ModalSegment = string | Record<string, string>;

// Se usa con `[relativeTo]="null"`: sin eso el enlace cuelga la salida auxiliar de la ruta que lo contiene y no de la raíz.
export function modalLink(...segments: ModalSegment[]): [{ outlets: { modal: ModalSegment[] } }] {
    return [{ outlets: { modal: segments } }];
}

export interface LegacyModalTarget {
    primary: string;
    modal: string;
}

// Enlaces anteriores a los modales: abren el modal sobre un fondo razonable en lugar de una página aparte.
export function redirectToModal(build: (route: ActivatedRouteSnapshot) => LegacyModalTarget): CanActivateFn {
    return (route): UrlTree => {
        const target = build(route);
        const tree = inject(Router).parseUrl(`${target.primary}(modal:${target.modal})`);
        tree.queryParams = { ...route.queryParams };
        return tree;
    };
}
