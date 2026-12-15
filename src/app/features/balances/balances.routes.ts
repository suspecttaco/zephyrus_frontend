import type { Routes } from "@angular/router";
import { BalancesLayoutComponent } from "./balances-layout.component";
import { BalancesPageComponent } from "./balances-page.component";
import { BalancesState } from "./balances-state.service";
import { BALANCE_TEXTS } from "./balances-texts";
import { MySharePageComponent } from "./my-share-page.component";

const { routeTitles } = BALANCE_TEXTS;

export const BALANCES_ROUTES: Routes = [
    {
        path: "",
        component: BalancesLayoutComponent,
        providers: [BalancesState],
        children: [
            { path: "", pathMatch: "full", title: routeTitles.main, component: BalancesPageComponent },
            { path: "mi-parte", title: routeTitles.myShare, component: MySharePageComponent },
            { path: "**", redirectTo: "" },
        ],
    },
];

export default BALANCES_ROUTES;
