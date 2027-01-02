import { adminGuard } from "./admin.guards";
import { ADMIN_ROUTES } from "./admin.routes";
import { AdminFrameComponent } from "./admin-frame.component";
import { AuditPageComponent } from "./audit/audit-page.component";
import { FeedbackPageComponent } from "./feedback/feedback-page.component";
import { NewsAdminPageComponent } from "./news/news-admin-page.component";
import { SupportAccountPageComponent } from "./support/support-account-page.component";
import { SupportPageComponent } from "./support/support-page.component";
import { UsersPageComponent } from "./users/users-page.component";

describe("rutas de administración", () => {
    const [root] = ADMIN_ROUTES;

    it("un solo padre con el marco y la guarda por rol", () => {
        expect(ADMIN_ROUTES).toHaveLength(1);
        expect(root.component).toBe(AdminFrameComponent);
        expect(root.canActivate).toEqual([adminGuard]);
    });

    it("hijos: redirección, usuarios, bitácora, comentarios, soporte, novedades y comodín, con sus títulos", () => {
        const children = root.children ?? [];
        expect(children.map((route) => route.path)).toEqual([
            "",
            "usuarios",
            "auditoria",
            "comentarios",
            "soporte",
            "soporte/:userId",
            "novedades",
            "**",
        ]);
        expect(children[0]?.redirectTo).toBe("usuarios");
        expect(children[1]?.title).toBe("Usuarios · Administración · Zaldeo");
        expect(children[1]?.component).toBe(UsersPageComponent);
        expect(children[1]?.providers).toHaveLength(2);
        expect(children[2]?.title).toBe("Bitácora · Administración · Zaldeo");
        expect(children[2]?.component).toBe(AuditPageComponent);
        expect(children[2]?.providers).toHaveLength(1);
        expect(children[3]?.title).toBe("Comentarios · Administración · Zaldeo");
        expect(children[3]?.component).toBe(FeedbackPageComponent);
        for (const index of [4, 5]) {
            expect(children[index]?.title).toBe("Soporte · Administración · Zaldeo");
            expect(children[index]?.providers).toHaveLength(2);
        }
        expect(children[4]?.component).toBe(SupportPageComponent);
        expect(children[5]?.component).toBe(SupportAccountPageComponent);
        expect(children[6]?.title).toBe("Novedades · Administración · Zaldeo");
        expect(children[6]?.component).toBe(NewsAdminPageComponent);
        expect(children[7]?.redirectTo).toBe("usuarios");
    });
});
