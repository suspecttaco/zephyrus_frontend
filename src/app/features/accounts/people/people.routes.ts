import type { Routes } from "@angular/router";
import { DebtDetailPageComponent } from "./debt-detail-page.component";
import { DebtFormPageComponent } from "./debt-form-page.component";
import { DebtsListPageComponent } from "./debts-list-page.component";
import { DebtsListState } from "./debts-list-state.service";
import { PeopleFrameComponent } from "./people-frame.component";
import { PeopleListPageComponent } from "./people-list-page.component";
import { PeopleListState } from "./people-list-state.service";
import { PeopleOverview } from "./people-overview.service";
import { PEOPLE_TEXTS } from "./people-texts";
import { peopleWriteGuard, unsavedDebtGuard, unsavedPersonGuard } from "./people.guards";
import { PersonDetailPageComponent } from "./person-detail-page.component";
import { PersonFormPageComponent } from "./person-form-page.component";

const { routeTitles } = PEOPLE_TEXTS;

export const PEOPLE_ROUTES: Routes = [
    {
        path: "",
        component: PeopleFrameComponent,
        providers: [PeopleOverview],
        children: [
            {
                path: "",
                pathMatch: "full",
                title: routeTitles.list,
                component: PeopleListPageComponent,
                providers: [PeopleListState],
            },
            {
                path: "deudas",
                pathMatch: "full",
                title: routeTitles.debts,
                component: DebtsListPageComponent,
                providers: [DebtsListState],
            },
        ],
    },
    {
        path: "nueva",
        title: routeTitles.newPerson,
        component: PersonFormPageComponent,
        data: { readOnly: "person" },
        canActivate: [peopleWriteGuard],
        canDeactivate: [unsavedPersonGuard],
    },
    {
        path: "deudas/nueva",
        title: routeTitles.newDebt,
        component: DebtFormPageComponent,
        data: { readOnly: "debt" },
        canActivate: [peopleWriteGuard],
        canDeactivate: [unsavedDebtGuard],
    },
    { path: "deudas/:id", title: routeTitles.debtDetail, component: DebtDetailPageComponent },
    {
        path: ":id/editar",
        title: routeTitles.editPerson,
        component: PersonFormPageComponent,
        data: { readOnly: "person" },
        canActivate: [peopleWriteGuard],
        canDeactivate: [unsavedPersonGuard],
    },
    { path: ":id", title: routeTitles.person, component: PersonDetailPageComponent },
    { path: "**", redirectTo: "" },
];

export default PEOPLE_ROUTES;
