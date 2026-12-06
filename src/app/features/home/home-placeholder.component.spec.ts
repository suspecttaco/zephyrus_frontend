import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService, type SessionUser } from "@app/core/auth";
import { HomePlaceholderComponent } from "./home-placeholder.component";

function setup(user: SessionUser) {
    const auth = {
        user: signal<SessionUser | null>(user),
        role: signal(user.role),
        logout: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }] });
    const fixture = TestBed.createComponent(HomePlaceholderComponent);
    fixture.detectChanges();
    return { auth, el: fixture.nativeElement as HTMLElement };
}

const USER: SessionUser = {
    id: "1",
    email: "ana@example.com",
    name: "Ana",
    role: "MEMBER",
    createdAt: "2026-12-05T00:00:00.000Z",
};

describe("HomePlaceholderComponent", () => {
    it("saluda por nombre y muestra correo y texto de rol", () => {
        const { el } = setup(USER);
        expect(el.querySelector("h1")?.textContent.trim()).toBe("Hola, Ana");
        expect(el.textContent).toContain("ana@example.com");
        expect([...el.querySelectorAll("dd")].map((dd) => dd.textContent.trim())).toEqual([
            "ana@example.com",
            "Miembro",
        ]);
    });

    it.each([
        ["HOUSEHOLD_ADMIN", "Administrador del hogar"],
        ["READER", "Lector"],
    ] as const)("traduce el rol %s", (role, label) => {
        const { el } = setup({ ...USER, role });
        expect(el.textContent).toContain(label);
    });

    it("«Cerrar sesión» llama a logout", () => {
        const { auth, el } = setup(USER);
        const button = [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cerrar sesión");
        expect(button).toBeDefined();
        button?.click();
        expect(auth.logout).toHaveBeenCalledTimes(1);
    });
});
