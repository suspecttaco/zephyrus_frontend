import { adminGuard } from "./admin.guards";
import { ADMIN_ROUTES } from "./admin.routes";
import { AdminFrameComponent } from "./admin-frame.component";
import { AuditPageComponent } from "./audit/audit-page.component";
import { FeedbackPageComponent } from "./feedback/feedback-page.component";
import { UsersPageComponent } from "./users/users-page.component";

describe("rutas de administración", () => {
    const [root] = ADMIN_ROUTES;

    it("un solo padre con el marco y la guarda por rol", () => {
        expect(ADMIN_ROUTES).toHaveLength(1);
        expect(root.component).toBe(AdminFrameComponent);
        expect(root.canActivate).toEqual([adminGuard]);
    });

    it("hijos: redirección, usuarios, bitácora, comentarios y comodín, con sus títulos", () => {
        const children = root.children ?? [];
        expect(children.map((route) => route.path)).toEqual(["", "usuarios", "auditoria", "comentarios", "**"]);
        expect(children[0]?.redirectTo).toBe("usuarios");
        expect(children[1]?.title).toBe("Usuarios · Administración · Zaldeo");
        expect(children[1]?.component).toBe(UsersPageComponent);
        expect(children[1]?.providers).toHaveLength(2);
        expect(children[2]?.title).toBe("Bitácora · Administración · Zaldeo");
        expect(children[2]?.component).toBe(AuditPageComponent);
        expect(children[2]?.providers).toHaveLength(1);
        expect(children[3]?.title).toBe("Comentarios · Administración · Zaldeo");
        expect(children[3]?.component).toBe(FeedbackPageComponent);
        expect(children[4]?.redirectTo).toBe("usuarios");
    });
});
