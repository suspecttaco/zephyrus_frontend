import { effect, inject, Injector, untracked } from "@angular/core";
import { Router, type CanActivateFn, type Routes, type UrlTree } from "@angular/router";
import { ActiveGroup } from "@app/core/groups";

// Sin `toObservable`: arrastra `ReplaySubject` al paquete inicial.
const toActiveGroup: CanActivateFn = () => {
    const active = inject(ActiveGroup);
    const router = inject(Router);
    const injector = inject(Injector);
    active.load();
    return new Promise<UrlTree>((resolve) => {
        const watch = effect(
            () => {
                const status = active.status();
                if (status !== "ready" && status !== "error") {
                    return;
                }
                const id = untracked(active.activeId);
                watch.destroy();
                resolve(
                    id === null
                        ? router.createUrlTree(["/grupo"])
                        : router.createUrlTree(["/grupo", id, "ajustes"], { fragment: "categorias" }),
                );
            },
            { injector },
        );
    });
};

const routes: Routes = [
    { path: "", pathMatch: "full", canActivate: [toActiveGroup], children: [] },
    { path: "**", canActivate: [toActiveGroup], children: [] },
];

export default routes;
