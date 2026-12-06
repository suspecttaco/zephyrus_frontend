import type { Routes } from "@angular/router";

export const routes: Routes = [{ path: "", loadChildren: () => import("@app/features/welcome/welcome.routes") }];
