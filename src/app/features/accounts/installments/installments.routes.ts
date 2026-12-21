import type { Routes } from "@angular/router";
import { redirectToModal } from "@app/shared";
import { writeAccessGuard } from "../accounts.guards";
import { InstallmentDetailPageComponent } from "./installment-detail-page.component";
import { InstallmentsPageComponent } from "./installments-page.component";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const { routeTitles } = INSTALLMENT_TEXTS;

// «nueva» es el enlace anterior al modal: lo abre sobre `/tarjetas`, con la tarjeta de `cuenta` si la trae.
const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: InstallmentsPageComponent },
    {
        path: "nueva",
        canActivate: [
            writeAccessGuard,
            redirectToModal((route) => {
                const card = route.queryParamMap.get("cuenta");
                return {
                    primary: "/tarjetas",
                    modal: card === null ? "compras/nueva" : `tarjeta/${encodeURIComponent(card)}/nueva-compra`,
                };
            }),
        ],
        children: [],
    },
    { path: ":id", title: routeTitles.detail, component: InstallmentDetailPageComponent },
];

export default routes;
