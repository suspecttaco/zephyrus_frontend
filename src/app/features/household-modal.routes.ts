import type { Routes } from "@angular/router";

// Un solo punto de entrada por prefijo: los hijos (guardas, textos de descarte y diálogo) se descargan al abrir el primer modal del área.
export const householdModalRoutes: Routes = [
    {
        path: "grupo",
        outlet: "modal",
        loadChildren: () => import("./groups/group-modal.routes"),
    },
    {
        path: "unirme",
        outlet: "modal",
        loadChildren: () => import("./invitations/join-modal.routes"),
    },
    {
        path: "gasto-grupo",
        outlet: "modal",
        loadChildren: () => import("./group-expenses/expense-modal.routes"),
    },
    {
        path: "liquidacion",
        outlet: "modal",
        loadChildren: () => import("./settlements/settlement-modal.routes"),
    },
    {
        path: "deuda-hogar",
        outlet: "modal",
        loadChildren: () => import("./household-debts/debt-modal.routes"),
    },
    {
        path: "deuda-personal",
        outlet: "modal",
        loadChildren: () => import("./accounts/people/personal-debt-modal.routes"),
    },
    {
        path: "contacto",
        outlet: "modal",
        loadChildren: () => import("./accounts/people/contact-modal.routes"),
    },
];
