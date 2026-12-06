import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService, type SessionUser } from "@app/core/auth";
import { NOW, TIME_ZONE } from "@app/shared";
import { HomePageComponent } from "./home-page.component";

const USER: SessionUser = {
    id: "1",
    email: "ana@example.com",
    name: "Ana López",
    role: "MEMBER",
    createdAt: "2026-12-05T00:00:00.000Z",
};

function setup(user: SessionUser | null = USER) {
    TestBed.configureTestingModule({
        providers: [
            { provide: AuthService, useValue: { user: signal(user) } },
            { provide: NOW, useValue: () => new Date("2026-12-05T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(HomePageComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("HomePageComponent", () => {
    it("saluda con el nombre completo y muestra la fecha larga de hoy", () => {
        const el = setup();
        expect(el.querySelector("h1")?.textContent.trim()).toBe("Hola, Ana López");
        expect(el.querySelector("zx-page-header p")?.textContent.trim()).toBe("Sábado, 5 de diciembre");
    });

    it("muestra el estado vacío honesto: icono, título y mensaje", () => {
        const el = setup();
        const empty = el.querySelector("zx-empty-state");
        expect(empty?.querySelector(".material-symbols-outlined")?.textContent).toBe("dashboard");
        expect(empty?.querySelector("h2")?.textContent.trim()).toBe("Todavía no hay nada que resumir");
        expect(empty?.querySelector("p")?.textContent.trim()).toBe(
            "Tu saldo, tus cuentas y tus últimos movimientos aparecerán aquí.",
        );
    });

    it("sin cifras, listas ni enlaces inventados", () => {
        const el = setup();
        expect(el.querySelector("a, ul, ol, table")).toBeNull();
        expect(el.textContent).not.toMatch(/\d{1,3}(,\d{3})*\.\d{2}/);
        expect(el.textContent).not.toContain("$");
    });
});
