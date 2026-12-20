import type { Routes } from "@angular/router";
import { redirectToModal } from "@app/shared";
import { AccountDetailPageComponent } from "./account-detail-page.component";
import { AccountsPageComponent } from "./accounts-page.component";
import { writeAccessGuard } from "./accounts.guards";
import { ACCOUNT_TEXTS } from "./accounts-texts";

const { routeTitles } = ACCOUNT_TEXTS;

// «nueva» y «:id/editar» son enlaces anteriores a los modales: abren el modal sobre la lista o el detalle.
const routes: Routes = [
    { path: "", title: routeTitles.list, component: AccountsPageComponent },
    {
        path: "nueva",
        canActivate: [writeAccessGuard, redirectToModal(() => ({ primary: "/cuentas", modal: "cuenta/nueva" }))],
        children: [],
    },
    { path: ":id", title: routeTitles.detail, component: AccountDetailPageComponent },
    {
        path: ":id/editar",
        canActivate: [
            writeAccessGuard,
            redirectToModal((route) => {
                const id = route.paramMap.get("id") ?? "";
                return { primary: `/cuentas/${id}`, modal: `cuenta/${id}/editar` };
            }),
        ],
        children: [],
    },
];

export default routes;
