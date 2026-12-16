import type { Routes } from "@angular/router";
import { SettlementDetailPageComponent } from "./settlement-detail-page.component";
import { SettlementFormPageComponent } from "./settlement-form-page.component";
import { settlementWriteGuard, unsavedSettlementGuard } from "./settlements.guards";
import { SettlementsPageComponent } from "./settlements-page.component";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

const { routeTitles } = SETTLEMENT_TEXTS;

export const SETTLEMENTS_ROUTES: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: SettlementsPageComponent },
    {
        path: "nueva",
        title: routeTitles.form,
        component: SettlementFormPageComponent,
        canActivate: [settlementWriteGuard],
        canDeactivate: [unsavedSettlementGuard],
    },
    { path: ":id", title: routeTitles.detail, component: SettlementDetailPageComponent },
    { path: "**", redirectTo: "" },
];

export default SETTLEMENTS_ROUTES;
