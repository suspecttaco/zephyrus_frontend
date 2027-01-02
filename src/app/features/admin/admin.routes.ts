import type { Routes } from "@angular/router";
import { AdminFrameComponent } from "./admin-frame.component";
import { ADMIN_TEXTS } from "./admin-texts";
import { adminGuard } from "./admin.guards";
import { AuditPageComponent } from "./audit/audit-page.component";
import { AuditState } from "./audit/audit-state.service";
import { FeedbackPageComponent } from "./feedback/feedback-page.component";
import { NewsAdminPageComponent } from "./news/news-admin-page.component";
import { SupportAccountPageComponent } from "./support/support-account-page.component";
import { SupportMutations } from "./support/support-mutations.service";
import { SupportPageComponent } from "./support/support-page.component";
import { SupportState } from "./support/support-state.service";
import { RoleMutations } from "./users/role-mutations.service";
import { UsersPageComponent } from "./users/users-page.component";
import { UsersState } from "./users/users-state.service";

export const ADMIN_ROUTES: Routes = [
    {
        path: "",
        component: AdminFrameComponent,
        canActivate: [adminGuard],
        children: [
            { path: "", pathMatch: "full", redirectTo: "usuarios" },
            {
                path: "usuarios",
                title: ADMIN_TEXTS.routeTitles.users,
                component: UsersPageComponent,
                providers: [UsersState, RoleMutations],
            },
            {
                path: "auditoria",
                title: ADMIN_TEXTS.routeTitles.audit,
                component: AuditPageComponent,
                providers: [AuditState],
            },
            {
                path: "comentarios",
                title: ADMIN_TEXTS.routeTitles.feedback,
                component: FeedbackPageComponent,
            },
            {
                path: "soporte",
                title: ADMIN_TEXTS.routeTitles.support,
                component: SupportPageComponent,
                providers: [SupportState, SupportMutations],
            },
            {
                path: "soporte/:userId",
                title: ADMIN_TEXTS.routeTitles.support,
                component: SupportAccountPageComponent,
                providers: [SupportState, SupportMutations],
            },
            {
                path: "novedades",
                title: ADMIN_TEXTS.routeTitles.news,
                component: NewsAdminPageComponent,
            },
            { path: "**", redirectTo: "usuarios" },
        ],
    },
];

export default ADMIN_ROUTES;
