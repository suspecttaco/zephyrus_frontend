import { inject } from "@angular/core";
import { Router, type CanActivateFn, type Routes } from "@angular/router";
import { MyReportsPageComponent } from "./my-reports-page.component";
import { MyReportsState } from "./my-reports-state.service";
import { REPORTS_TEXTS } from "./reports-texts";

// «Analítica» es del hogar: el enlace anterior va a sus reportes. Redirigir desde la guarda no deja la dirección vieja en el historial.
const householdAnalytics: CanActivateFn = (route) =>
    route.queryParamMap.get("vista") === "analitica"
        ? inject(Router).createUrlTree(["/reportes-hogar"], { queryParams: route.queryParams })
        : true;

export const REPORTS_ROUTES: Routes = [
    {
        path: "",
        pathMatch: "full",
        title: REPORTS_TEXTS.routeTitles.reports,
        component: MyReportsPageComponent,
        canActivate: [householdAnalytics],
        runGuardsAndResolvers: "paramsOrQueryParamsChange",
        providers: [MyReportsState],
    },
    { path: "**", redirectTo: "" },
];

export default REPORTS_ROUTES;
