import type { Routes } from "@angular/router";

// Un solo punto de entrada por prefijo: los hijos (guardas, textos de descarte y diálogo) se descargan al abrir el primer modal del área.
export const householdModalRoutes: Routes = [
    {
        path: "grupo",
        outlet: "modal",
        loadChildren: () => import("./groups/group-modal.routes"),
    },
    {
        path: "gasto-grupo",
        outlet: "modal",
        loadChildren: () => import("./group-expenses/expense-modal.routes"),
    },
];
