import { signal } from "@angular/core";
import { provideRouter } from "@angular/router";
import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { PreferencesService } from "@app/core/preferences";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import { THEME_STORAGE } from "@app/core/theme";
import { NOW, TIME_ZONE, ToastService } from "@app/shared";
import { ProfilePageComponent } from "./profile-page.component";
import { queryButton, queryInput } from "@app/testing/dom";

const USER: SessionUser = {
    id: "1",
    email: "ana@example.com",
    name: "Ana López",
    role: "MEMBER",
    createdAt: "2026-12-02T18:00:00.000Z",
    emailVerified: true,
};

class FakeStorage {
    readonly data = new Map<string, string>();
    getItem(key: string) {
        return this.data.get(key) ?? null;
    }
    setItem(key: string, value: string) {
        this.data.set(key, value);
    }
}

function toggleTheme(el: HTMLElement): void {
    queryButton(el, "button[role='switch']").click();
}

function setup(user: SessionUser = USER, storage = new FakeStorage()) {
    const auth = { user: signal<SessionUser | null>(user), role: signal<GlobalRole>(user.role), logout: vi.fn() };
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { ...auth, status: signal("authenticated") } },
            { provide: THEME_STORAGE, useValue: storage },
            { provide: NOW, useValue: () => new Date("2026-12-05T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    return {
        fixture,
        auth: TestBed.inject(AuthService) as unknown as typeof auth,
        storage,
        el: fixture.nativeElement as HTMLElement,
    };
}

afterEach(() => {
    document.documentElement.removeAttribute("data-theme");
});

describe("ProfilePageComponent", () => {
    it("muestra el h1 «Perfil» y la tarjeta de identidad con avatar, nombre, correo y fecha de alta medium", () => {
        const { el } = setup();
        expect(el.querySelector("h1")?.textContent.trim()).toBe("Perfil");
        expect(el.querySelector("section")?.getAttribute("aria-label")).toBe("Identidad de cuenta");
        expect(el.querySelector("zx-avatar")?.textContent.trim()).toBe("AL");
        expect(el.querySelector("#profile-name")?.textContent.trim()).toBe("Ana López");
        expect(el.textContent).toContain("ana@example.com");
        expect(el.textContent).toContain("Cuenta creada el 2 dic 2026");
    });

    it.each([
        ["HOUSEHOLD_ADMIN", "Administrador del hogar"],
        ["MEMBER", "Miembro"],
        ["READER", "Lector"],
    ] as const)("rol %s: píldora «%s» redondeada, igual para todos los roles", (role, label) => {
        const { el } = setup({ ...USER, role });
        const pill = el.querySelector("[data-testid='profile-role']");
        expect(pill?.textContent.trim()).toBe(label);
        expect(pill?.classList.contains("rounded-full")).toBe(true);
    });

    it("calca del mockup: textos de ayuda por ancho, interruptor nombrado y buscador de zona", () => {
        const { el } = setup();
        const hint = el.querySelector("[data-testid='profile-identifier']");
        expect(hint?.querySelector("span.max-sm\\:hidden")?.textContent).toBe(
            "Compártelo con quien administre un grupo para que te agregue.",
        );
        expect(hint?.querySelector("span.sm\\:hidden")?.textContent).toBe(
            "Compártelo si alguien te invitará a un grupo familiar o necesitarás soporte.",
        );
        expect(el.querySelector("button[role='switch']")?.getAttribute("aria-label")).toBe("Activar modo oscuro");
        expect(el.querySelector("h1")?.classList.contains("max-sm:sr-only")).toBe(true);
    });

    it("estructura por secciones: h2 de Datos personales, Preferencias, Seguridad y Sesión sobre tarjetas", () => {
        const { el } = setup();
        const sections = [...el.querySelectorAll("zx-profile-section section")];
        expect(sections.map((s) => s.querySelector("h2")?.textContent.trim())).toEqual([
            "Datos personales",
            "Preferencias",
            "Seguridad",
            "Sesión",
        ]);
        for (const section of sections) {
            expect(section.classList.contains("bg-surface")).toBe(true);
            expect(section.getAttribute("aria-labelledby")).toBe(section.querySelector("h2")?.id);
        }
    });

    it("Preferencias es una lista de cuatro filas con «Modo oscuro», moneda, formato regional y zona horaria", () => {
        const { el } = setup();
        const preferences = [...el.querySelectorAll("zx-profile-section")].find(
            (s) => s.querySelector("h2")?.textContent.trim() === "Preferencias",
        );
        const list = preferences?.querySelector("ul");
        expect(list?.classList.contains("divide-y")).toBe(true);
        expect(list?.querySelectorAll(":scope > li")).toHaveLength(4);
        expect(list?.textContent).toContain("Modo oscuro");
        expect(list?.textContent).toContain("Se guarda en tu cuenta y se aplica en todos tus dispositivos.");
        expect(list?.textContent).not.toContain("Se guarda solo en este dispositivo.");
    });

    it("el interruptor refleja el tema actual y lo cambia de inmediato", () => {
        const { fixture, el, storage } = setup();
        const toggle = queryButton(el, "button[role='switch']");
        expect(toggle.getAttribute("aria-checked")).toBe("false");
        toggle.click();
        fixture.detectChanges();
        expect(toggle.getAttribute("aria-checked")).toBe("true");
        expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
        expect(storage.data.get("zx.theme")).toBe("dark");
        toggle.click();
        fixture.detectChanges();
        expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    });

    it("con el tema oscuro guardado, al abrir el interruptor ya está activo", () => {
        const storage = new FakeStorage();
        storage.setItem("zx.theme", "dark");
        const { el } = setup(USER, storage);
        expect(el.querySelector("button[role='switch']")?.getAttribute("aria-checked")).toBe("true");
    });

    it("«Cerrar sesión» llama a logout y muestra el aviso", () => {
        const { auth, el } = setup();
        const button = [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Cerrar sesión"));
        button?.click();
        expect(auth.logout).toHaveBeenCalledTimes(1);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((t) => t.message),
        ).toEqual(["Cerraste sesión."]);
    });

    it("no muestra datos que /auth/me no entrega ni campos de contraseña en la página", () => {
        const { el } = setup();
        expect(el.textContent).not.toMatch(/teléfono|dirección/i);
        expect(el.querySelector("input[type='password']")).toBeNull();
    });

    it("limita el ancho al del mockup", () => {
        const { el } = setup();
        expect(el.querySelector("div")?.classList.contains("max-w-[53rem]")).toBe(true);
    });

    it("hasUnsavedChanges suma el de las preferencias y solo el tema no cuenta", async () => {
        const { fixture, el } = setup();
        toggleTheme(el);
        fixture.detectChanges();
        expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        const http = TestBed.inject(HttpTestingController);
        http.match(() => true).forEach((request) => {
            if (request.request.url.endsWith("/monedas")) {
                request.flush({
                    data: [
                        { code: "MXN", name: "x", minorUnits: 2 },
                        { code: "USD", name: "y", minorUnits: 2 },
                    ],
                });
            } else if (request.request.url.endsWith("/locales")) {
                request.flush({ data: [{ code: "es-MX", name: "x" }] });
            }
        });
        const service = TestBed.inject(PreferencesService);
        const loading = service.load();
        http.expectOne(`/api/v1/usuarios/${USER.id}/preferencias`).flush({
            userId: USER.id,
            currency: "MXN",
            locale: "es-MX",
            theme: "LIGHT",
            updatedAt: "2026-12-15T18:00:00.000Z",
        });
        await loading;
        await new Promise((resolve) => setTimeout(resolve, 0));
        fixture.detectChanges();
        const select = el.querySelector<HTMLSelectElement>("[data-testid='preferences-currency'] select");
        if (!select) {
            throw new Error("Falta el selector de moneda");
        }
        select.value = "USD";
        select.dispatchEvent(new Event("change"));
        fixture.detectChanges();
        expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });

    it("hasUnsavedChanges refleja el formulario", () => {
        const { fixture, el } = setup();
        expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        const input = queryInput(el, "input[autocomplete='name']");
        input.value = "Otra";
        input.dispatchEvent(new Event("input"));
        fixture.detectChanges();
        expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });

    describe("Tu identificador", () => {
        const ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11";
        const own = { ...USER, id: ID };
        const copyButton = (el: HTMLElement) =>
            [...el.querySelectorAll("[data-testid='profile-identifier'] button")].find((button) =>
                button.textContent.includes("Copiar"),
            ) as HTMLButtonElement;
        const toasts = () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message);

        const original = Object.getOwnPropertyDescriptor(Navigator.prototype, "clipboard");
        const stubClipboard = (value: unknown) => {
            Object.defineProperty(navigator, "clipboard", { value, configurable: true });
        };

        afterEach(() => {
            Reflect.deleteProperty(navigator, "clipboard");
            if (original) {
                Object.defineProperty(Navigator.prototype, "clipboard", original);
            }
            TestBed.inject(ToastService).clear();
        });

        it("muestra el identificador completo de la sesión con su ayuda", () => {
            const { el } = setup(own);
            const block = el.querySelector("[data-testid='profile-identifier']");
            expect(block?.textContent).toContain("Tu identificador");
            expect(block?.querySelector("code")?.textContent.trim()).toBe(ID);
            expect(block?.textContent).toContain("Compártelo con quien administre un grupo para que te agregue.");
        });

        it("«Copiar» escribe el identificador exacto en el portapapeles y avisa", async () => {
            const writeText = vi.fn().mockResolvedValue(undefined);
            stubClipboard({ writeText });
            const { el } = setup(own);
            copyButton(el).click();
            await Promise.resolve();
            await Promise.resolve();
            expect(writeText).toHaveBeenCalledExactlyOnceWith(ID);
            expect(toasts()).toContain("Identificador copiado.");
        });

        it("si el portapapeles rechaza, el texto queda y se avisa que lo seleccione", async () => {
            stubClipboard({ writeText: vi.fn().mockRejectedValue(new Error("denied")) });
            const { el } = setup(own);
            copyButton(el).click();
            await Promise.resolve();
            await Promise.resolve();
            expect(toasts()).toContain("Selecciona el identificador y cópialo.");
            expect(el.querySelector("[data-testid='profile-identifier'] code")?.textContent.trim()).toBe(ID);
        });

        it("sin portapapeles disponible también avisa y no rompe", async () => {
            stubClipboard(undefined);
            const { el } = setup(own);
            copyButton(el).click();
            await Promise.resolve();
            await Promise.resolve();
            expect(toasts()).toContain("Selecciona el identificador y cópialo.");
        });
    });

    it("muestra el estado del correo, «Cambiar contraseña» como modal y los enlaces legales", () => {
        const { el } = setup({ ...USER, emailVerified: false });
        expect(el.querySelector("[data-testid='email-status']")?.textContent).toContain("Correo sin confirmar");
        const link = [...el.querySelectorAll("a")].find((a) => a.textContent.includes("Cambiar contraseña"));
        expect(link?.getAttribute("href")).toBe("/(modal:contrasena)");
        const hrefs = [...el.querySelectorAll("zx-legal-links a")].map((a) => a.getAttribute("href"));
        expect(hrefs).toEqual(["/privacidad.html", "/terminos.html"]);
    });
});
