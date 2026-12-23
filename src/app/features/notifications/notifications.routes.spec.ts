import { NOTIFICATIONS_ROUTES } from "./notifications.routes";
import { notificationModalRoutes } from "./notification-modal.routes";

describe("rutas de notificaciones", () => {
    it("la URL anterior solo redirige al modal y lo desconocido va a la raíz", () => {
        expect(NOTIFICATIONS_ROUTES.map((route) => route.path)).toEqual(["", "**"]);
        expect(NOTIFICATIONS_ROUTES[0]?.component).toBeUndefined();
        expect(NOTIFICATIONS_ROUTES[0]?.canActivate).toHaveLength(1);
        expect(NOTIFICATIONS_ROUTES[1]?.redirectTo).toBe("");
    });

    it("el modal es una ruta auxiliar de 3xl, sin textos de descarte", () => {
        expect(notificationModalRoutes).toMatchObject([
            { outlet: "modal", path: "notificaciones", data: { modal: { size: "3xl" } } },
        ]);
        expect(notificationModalRoutes[0]?.data?.["modal"]).not.toHaveProperty("discard");
    });
});
