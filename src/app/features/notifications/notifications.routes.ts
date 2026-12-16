import type { Routes } from "@angular/router";
import { NOTIFICATION_TEXTS } from "@app/core/notifications";
import { NotificationsPageComponent } from "./notifications-page.component";

export const NOTIFICATIONS_ROUTES: Routes = [
    { path: "", pathMatch: "full", title: NOTIFICATION_TEXTS.routeTitle, component: NotificationsPageComponent },
    { path: "**", redirectTo: "" },
];

export default NOTIFICATIONS_ROUTES;
