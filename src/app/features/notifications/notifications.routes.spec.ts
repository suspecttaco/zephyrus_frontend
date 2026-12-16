import { NOTIFICATIONS_ROUTES } from "./notifications.routes";
import { NotificationsPageComponent } from "./notifications-page.component";

describe("NOTIFICATIONS_ROUTES", () => {
    it("trae la bandeja con su título y redirige lo desconocido a la raíz", () => {
        expect(NOTIFICATIONS_ROUTES.map((route) => route.path)).toEqual(["", "**"]);
        expect(NOTIFICATIONS_ROUTES[0]?.title).toBe("Notificaciones · Zephyrus");
        expect(NOTIFICATIONS_ROUTES[0]?.component).toBe(NotificationsPageComponent);
        expect(NOTIFICATIONS_ROUTES[0]?.pathMatch).toBe("full");
        expect(NOTIFICATIONS_ROUTES[1]?.redirectTo).toBe("");
    });
});
