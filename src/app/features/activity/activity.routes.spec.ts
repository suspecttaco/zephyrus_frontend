import { ActivityPageComponent } from "./activity-page.component";
import { ACTIVITY_ROUTES } from "./activity.routes";

describe("ACTIVITY_ROUTES", () => {
    it("trae la pantalla con su título y redirige lo desconocido a la raíz", () => {
        expect(ACTIVITY_ROUTES.map((route) => route.path)).toEqual(["", "**"]);
        expect(ACTIVITY_ROUTES[0]?.title).toBe("Actividad · Zephyrus");
        expect(ACTIVITY_ROUTES[0]?.component).toBe(ActivityPageComponent);
        expect(ACTIVITY_ROUTES[1]?.redirectTo).toBe("");
    });
});
