import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { BULK_COLLECT_DISCARD_TEXTS, CONTACT_DISCARD_TEXTS } from "./contact-discard-texts";
import { peopleWriteGuard } from "./people.guards";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./contact-form-dialog.component").then((m) => m.ContactFormDialogComponent);

const loadCollect = () => import("./bulk-collect-dialog.component").then((m) => m.BulkCollectDialogComponent);

const collectData = {
    readOnly: "collect",
    modal: { load: loadCollect, size: "2xl", discard: BULK_COLLECT_DISCARD_TEXTS } satisfies ModalRouteData,
};

const data = {
    readOnly: "person",
    modal: { load: loadForm, size: "lg", discard: CONTACT_DISCARD_TEXTS } satisfies ModalRouteData,
};

// Las rutas son relativas al prefijo «contacto» de la salida «modal»; el contacto viaja como parámetro de la ruta.
const routes: Routes = [
    { path: "nuevo", loadComponent: loadHost, canActivate: [peopleWriteGuard], canDeactivate: [modalLeaveGuard], data },
    {
        path: ":id/editar",
        loadComponent: loadHost,
        canActivate: [peopleWriteGuard],
        canDeactivate: [modalLeaveGuard],
        data,
    },
    {
        path: ":id/cobrar",
        loadComponent: loadHost,
        canActivate: [peopleWriteGuard],
        canDeactivate: [modalLeaveGuard],
        data: collectData,
    },
];

export default routes;
