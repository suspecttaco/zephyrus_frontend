import { inject } from "@angular/core";
import { Router, type CanActivateFn, type Routes } from "@angular/router";
import { writeAccessGuard } from "../accounts.guards";
import { InstallmentDetailPageComponent } from "./installment-detail-page.component";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const { routeTitles } = INSTALLMENT_TEXTS;

// La lista vive en la pestaña de compras a plazos de /movimientos; `cuenta` ya no filtra y se descarta.
const toInstallmentsTab: CanActivateFn = (route, state) => {
    const status = route.queryParamMap.get("estado");
    const page = route.queryParamMap.get("pagina");
    const router = inject(Router);
    // Un enlace anterior `/tarjetas(modal:…)` conserva su salida auxiliar para que el modal siga abriéndose.
    const modal = /\(modal:[^)]*\)/.exec(state.url.split("?")[0] ?? "")?.[0] ?? "";
    const tree = router.parseUrl(`/movimientos${modal}`);
    tree.queryParams = {
        vista: "plazos",
        ...(status === null ? {} : { estado: status }),
        ...(page === null ? {} : { "pagina-plazos": page }),
    };
    return tree;
};

// «nueva» es el enlace anterior al modal: lo abre sobre la pestaña de plazos, con la tarjeta de `cuenta` si la trae.
const toPurchaseModal: CanActivateFn = (route) => {
    const card = route.queryParamMap.get("cuenta");
    const modal = card === null ? "compras/nueva" : `tarjeta/${encodeURIComponent(card)}/nueva-compra`;
    const tree = inject(Router).parseUrl(`/movimientos(modal:${modal})`);
    tree.queryParams = { vista: "plazos" };
    return tree;
};

const routes: Routes = [
    { path: "", pathMatch: "full", canActivate: [toInstallmentsTab], children: [] },
    { path: "nueva", canActivate: [writeAccessGuard, toPurchaseModal], children: [] },
    { path: ":id", title: routeTitles.detail, component: InstallmentDetailPageComponent },
];

export default routes;
