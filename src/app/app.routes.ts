import type { Routes } from "@angular/router";
import { anonymousGuard, authGuard } from "@app/core/auth";
import { accountModalRoutes } from "@app/features/accounts/account-modal.routes";
import { paymentModalRoutes } from "@app/features/accounts/cutoffs/payment-modal.routes";
import { installmentModalRoutes } from "@app/features/accounts/installments/installment-modal.routes";
import { movementModalRoutes } from "@app/features/accounts/movements/movement-modal.routes";
import { legacyContactsRedirect } from "@app/features/accounts/people/legacy-redirect";
import { recurringModalRoutes } from "@app/features/accounts/recurring/recurring-modal.routes";
import { householdModalRoutes } from "@app/features/household-modal.routes";
import { notificationModalRoutes } from "@app/features/notifications/notification-modal.routes";

export const routes: Routes = [
    // Sin guarda: la vuelta de Google abre aquí la sesión y aplica «mantener sesión».
    {
        path: "acceso/google",
        title: "Acceso · Zaldeo",
        loadComponent: () =>
            import("@app/features/auth/google-return-page.component").then((m) => m.GoogleReturnPageComponent),
    },
    {
        path: "acceso",
        title: "Acceso · Zaldeo",
        canActivate: [anonymousGuard],
        loadChildren: () => import("@app/features/auth/access.routes"),
    },
    // Sin guarda: se abre con y sin sesión, y `authGuard` copiaría el fragmento con el código a `retorno`.
    {
        path: "invitacion",
        title: "Invitación · Zaldeo",
        loadComponent: () =>
            import("@app/features/invitations/invitation-page.component").then((m) => m.InvitationPageComponent),
    },
    { path: "personas", redirectTo: legacyContactsRedirect },
    {
        path: "verificar-correo",
        title: "Verificar correo · Zaldeo",
        loadComponent: () =>
            import("@app/features/account/verify-email-page.component").then((m) => m.VerifyEmailPageComponent),
    },
    {
        path: "restablecer-contrasena",
        title: "Restablecer contraseña · Zaldeo",
        loadComponent: () =>
            import("@app/features/account/reset-password-page.component").then((m) => m.ResetPasswordPageComponent),
    },
    {
        path: "confirmar-correo-nuevo",
        title: "Confirmar correo nuevo · Zaldeo",
        loadComponent: () =>
            import("@app/features/account/confirm-email-change-page.component").then(
                (m) => m.ConfirmEmailChangePageComponent,
            ),
    },
    {
        path: "cancelar-cambio-correo",
        title: "Cancelar cambio de correo · Zaldeo",
        loadComponent: () =>
            import("@app/features/account/cancel-email-change-page.component").then(
                (m) => m.CancelEmailChangePageComponent,
            ),
    },
    {
        path: "",
        canActivate: [authGuard],
        loadComponent: () => import("@app/features/shell/shell.component").then((m) => m.ShellComponent),
        children: [
            ...accountModalRoutes,
            ...installmentModalRoutes,
            ...movementModalRoutes,
            ...paymentModalRoutes,
            ...recurringModalRoutes,
            ...householdModalRoutes,
            ...notificationModalRoutes,
            {
                path: "contrasena",
                outlet: "modal",
                loadChildren: () => import("@app/features/account/change-password.routes"),
            },
            {
                path: "vincular-google",
                outlet: "modal",
                loadChildren: () => import("@app/features/account/google/link-google.routes"),
            },
            {
                path: "desvincular-google",
                outlet: "modal",
                loadChildren: () => import("@app/features/account/google/unlink-google.routes"),
            },
            {
                path: "comentario",
                outlet: "modal",
                loadChildren: () => import("@app/features/feedback/feedback-modal.routes"),
            },
            {
                path: "aviso",
                outlet: "modal",
                loadChildren: () => import("@app/features/news/news-modal.routes"),
            },
            {
                path: "novedad",
                outlet: "modal",
                loadChildren: () => import("@app/features/admin/news/news-editor-modal.routes"),
            },
            {
                path: "instalar",
                outlet: "modal",
                loadChildren: () => import("@app/features/install/install-modal.routes"),
            },
            {
                path: "prestamo",
                outlet: "modal",
                loadChildren: () => import("@app/features/accounts/loans-investments/loan-modal.routes"),
            },
            {
                path: "inversion",
                outlet: "modal",
                loadChildren: () => import("@app/features/accounts/loans-investments/investment-modal.routes"),
            },
            {
                path: "presupuesto",
                outlet: "modal",
                loadChildren: () => import("@app/features/reports/budget-modal.routes"),
            },
            {
                path: "",
                pathMatch: "full",
                title: "Inicio · Zaldeo",
                loadChildren: () => import("@app/features/accounts/dashboard/dashboard.routes"),
            },
            {
                path: "perfil",
                title: "Perfil · Zaldeo",
                loadChildren: () => import("@app/features/profile/profile.routes"),
            },
            {
                path: "cuentas",
                title: "Cuentas · Zaldeo",
                loadChildren: () => import("@app/features/accounts/accounts.routes"),
            },
            {
                path: "movimientos",
                loadChildren: () => import("@app/features/accounts/movements/movements.routes"),
            },
            {
                path: "tarjetas",
                loadChildren: () => import("@app/features/accounts/installments/installments.routes"),
            },
            {
                path: "cortes",
                loadChildren: () => import("@app/features/accounts/cutoffs/cutoffs.routes"),
            },
            {
                path: "pagos-recurrentes",
                loadChildren: () => import("@app/features/accounts/recurring/recurring.routes"),
            },
            {
                path: "grupo",
                loadChildren: () => import("@app/features/groups/groups.routes"),
            },
            {
                path: "gastos-grupo",
                loadChildren: () => import("@app/features/group-expenses/expenses.routes"),
            },
            {
                path: "balances",
                loadChildren: () => import("@app/features/balances/balances.routes"),
            },
            {
                path: "liquidaciones",
                loadChildren: () => import("@app/features/settlements/settlements.routes"),
            },
            {
                path: "deudas",
                loadChildren: () => import("@app/features/household-debts/debts.routes"),
            },
            {
                path: "notificaciones",
                loadChildren: () => import("@app/features/notifications/notifications.routes"),
            },
            {
                path: "actividad",
                loadChildren: () => import("@app/features/activity/activity.routes"),
            },
            {
                path: "contactos",
                loadChildren: () => import("@app/features/accounts/people/people.routes"),
            },
            {
                path: "prestamos",
                loadChildren: () => import("@app/features/accounts/loans-investments/loans.routes"),
            },
            {
                path: "inversiones",
                loadChildren: () => import("@app/features/accounts/loans-investments/investments.routes"),
            },
            {
                path: "presupuestos",
                loadChildren: () => import("@app/features/reports/budgets.routes"),
            },
            {
                path: "reportes",
                loadChildren: () => import("@app/features/reports/reports.routes"),
            },
            {
                path: "reportes-hogar",
                loadChildren: () => import("@app/features/reports/household-reports.routes"),
            },
            {
                path: "categorias",
                loadChildren: () => import("@app/features/groups/categories/legacy-categories.routes"),
            },
            {
                path: "listas",
                loadChildren: () => import("@app/features/shopping-lists/shopping.routes"),
            },
            {
                path: "novedades",
                loadChildren: () => import("@app/features/news/news.routes"),
            },
            {
                path: "administracion",
                loadChildren: () => import("@app/features/admin/admin.routes"),
            },
            {
                path: "**",
                title: "No encontrada · Zaldeo",
                loadComponent: () =>
                    import("@app/features/shell/not-found-page.component").then((m) => m.NotFoundPageComponent),
            },
        ],
    },
];
