import type { Routes } from "@angular/router";
import { DashboardPageComponent } from "./dashboard-page.component";

const routes: Routes = [{ path: "", component: DashboardPageComponent, data: { layout: "wide" } }];

export default routes;
