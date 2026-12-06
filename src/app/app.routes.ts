import type { Routes } from "@angular/router";
import { anonymousGuard, authGuard } from "@app/core/auth";

export const routes: Routes = [
    {
        path: "acceso",
        title: "Acceso · Zephyrus",
        canActivate: [anonymousGuard],
        loadChildren: () => import("@app/features/auth/access.routes"),
    },
    {
        path: "",
        title: "Inicio · Zephyrus",
        canActivate: [authGuard],
        loadChildren: () => import("@app/features/home/home.routes"),
    },
    { path: "**", redirectTo: "" },
];
