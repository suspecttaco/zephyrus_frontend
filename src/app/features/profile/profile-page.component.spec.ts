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
import { REMINDER_TEXTS } from "./reminders-texts";
import { queryButton, queryInput } from "@app/testing/dom";
import { fakeAuthMethods, WITHOUT_PASSWORD } from "@app/testing/auth-methods";
import { fakeGoogle } from "@app/testing/google";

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

function setup(user: SessionUser = USER, storage = new FakeStorage(), methods = fakeAuthMethods()) {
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
            methods.provider,
            ...fakeGoogle(true).providers,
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
        ["SYSTEM_ADMIN", "Administrador del sistema"],
        ["MEMBER", "Miembro"],
        ["READER", "Lector"],
    ] as const)("rol %s: píldora «%s» redondeada, igual para todos los roles", (role, label) => {
        const { el } = setup({ ...USER, role });
        const pill = el.querySelector("[data-testid='profile-role']");
        expect(pill?.textContent.trim()).toBe(label);
        expect(pill?.classList.contains("rounded-full")).toBe(true);
    });

    it("la sección «Categorías» va entre Recordatorios y Seguridad (F69 R1)", () => {
        const { el } = setup();
        const headings = [...el.querySelectorAll("section h2")].map((h) => h.textContent.trim());
        expect(headings.indexOf("Categorías")).toBe(headings.indexOf(REMINDER_TEXTS.title) + 1);
    });

    it("calca del mockup: interruptor nombrado y buscador de zona", () => {
        const { el } = setup();
        expect(el.querySelector("button[role='switch']")?.getAttribute("aria-label")).toBe("Activar modo oscuro");
        expect(el.querySelector("h1")?.classList.contains("max-sm:sr-only")).toBe(true);
    });

    it("estructura por secciones: h2 de Datos personales, Preferencias, Recordatorios, Seguridad, Cuentas vinculadas y Sesión sobre tarjetas", () => {
        const { el } = setup();
        const sections = [...el.querySelectorAll("zx-profile-section section")];
        expect(sections.map((s) => s.querySelector("h2")?.textContent.trim())).toEqual([
            "Datos personales",
            "Preferencias",
            "Recordatorios",
            "Seguridad",
            "Cuentas vinculadas",
            "Sesión",
            "Eliminar cuenta",
        ]);
        for (const section of sections) {
            expect(section.classList.contains("bg-surface")).toBe(true);
            expect(section.getAttribute("aria-labelledby")).toBe(section.querySelector("h2")?.id);
        }
    });

    it("Preferencias es una lista de cinco filas con «Modo oscuro», paleta, moneda, formato regional y zona horaria", () => {
        const { el } = setup();
        const preferences = [...el.querySelectorAll("zx-profile-section")].find(
            (s) => s.querySelector("h2")?.textContent.trim() === "Preferencias",
        );
        const list = preferences?.querySelector("ul");
        expect(list?.classList.contains("divide-y")).toBe(true);
        expect(list?.querySelectorAll(":scope > li")).toHaveLength(5);
        expect(list?.textContent).toContain("Paleta de colores");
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
        // La nota de recordatorios menciona los avisos «al teléfono»; no es un dato de la persona.
        expect(el.textContent.replace(REMINDER_TEXTS.note, "")).not.toMatch(/teléfono|dirección/i);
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

    it("ya no muestra el identificador de la cuenta ni «Copiar»", () => {
        const { el } = setup({ ...USER, id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11" });
        expect(el.querySelector("[data-testid='profile-identifier']")).toBeNull();
        expect(el.textContent).not.toContain("identificador");
        expect(el.textContent).not.toContain("Copiar");
        expect(el.textContent).not.toContain("0b6f6d52");
        const card = el.querySelector("section[aria-label]");
        expect(card?.querySelector("zx-avatar")?.classList.contains("sm:row-span-2")).toBe(false);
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

describe("ProfilePageComponent: eliminar cuenta", () => {
    it("tras «Sesión» ofrece la sección con el aviso y el enlace de peligro a la página de borrado", () => {
        const { el } = setup();
        const sections = [...el.querySelectorAll("section h2")].map((heading) => heading.textContent.trim());
        expect(sections.indexOf("Eliminar cuenta")).toBe(sections.indexOf("Sesión") + 1);
        expect(el.textContent).toContain("Borra tu cuenta y tus datos privados. No se puede deshacer.");
        const link = el.querySelector<HTMLAnchorElement>("a[href='/perfil/eliminar-cuenta']");
        expect(link?.textContent).toContain("Eliminar cuenta");
        expect(link?.classList.contains("bg-error")).toBe(true);
        expect(link?.classList.contains("min-h-11")).toBe(true);
    });
});

describe("ProfilePageComponent: acceso de la cuenta", () => {
    const security = (el: HTMLElement) =>
        [...el.querySelectorAll("zx-profile-section")].find((section) => section.textContent.includes("Seguridad"));

    it.each([
        [undefined, "Cambiar contraseña"],
        [WITHOUT_PASSWORD, "Crear contraseña"],
    ])("lee los métodos y «Seguridad» ofrece %o → %s", (value, label) => {
        const methods = fakeAuthMethods(value);
        const { el } = setup(USER, new FakeStorage(), methods);
        expect(methods.load).toHaveBeenCalled();
        expect(security(el)?.querySelector("a")?.textContent.replace("lock_reset", "").trim()).toBe(label);
    });

    it("Google va en su propia tarjeta, tras «Seguridad»", () => {
        const { el } = setup();
        expect(security(el)?.textContent).not.toContain("Google");
        const card = security(el)?.nextElementSibling;
        expect(card?.tagName).toBe("ZX-GOOGLE-SECTION");
        expect(card?.querySelector("h2")?.textContent.trim()).toBe("Cuentas vinculadas");
        expect(card?.querySelector("a")?.textContent.trim()).toBe("Vincular con Google");
    });

    it("cambia a «Cambiar contraseña» sin recrear el enlace", () => {
        const methods = fakeAuthMethods(WITHOUT_PASSWORD);
        const { el, fixture } = setup(USER, new FakeStorage(), methods);
        const link = security(el)?.querySelector("a");
        methods.passwordSaved();
        fixture.detectChanges();
        expect(security(el)?.querySelector("a")).toBe(link);
        expect(link?.textContent).toContain("Cambiar contraseña");
    });

    it("mientras carga muestra el esqueleto en «Seguridad» y el resto del perfil sigue", () => {
        const { el } = setup(USER, new FakeStorage(), fakeAuthMethods(null));
        expect(security(el)?.querySelector("zx-skeleton")).not.toBeNull();
        expect(security(el)?.querySelector("a")).toBeNull();
        expect(el.querySelector("zx-profile-form form")).not.toBeNull();
    });

    it("si falla ofrece «Reintentar» solo en «Seguridad»", () => {
        const methods = fakeAuthMethods(null);
        methods.error.set(new Error("x"));
        const { el } = setup(USER, new FakeStorage(), methods);
        methods.load.mockClear();
        security(el)?.querySelector<HTMLButtonElement>("zx-error-state button")?.click();
        expect(methods.load).toHaveBeenCalledTimes(1);
        expect(el.querySelector("zx-profile-form form")).not.toBeNull();
    });
});

describe("ProfilePageComponent: recordatorios (F68 R8)", () => {
    it("va tras «Preferencias» con la nota de que los avisos se quedan en la app", () => {
        const { el } = setup();
        const section = [...el.querySelectorAll("zx-profile-section")].find(
            (item) => item.querySelector("h2")?.textContent.trim() === "Recordatorios",
        );
        expect(section?.textContent).toContain(
            "Los avisos llegan a tus notificaciones dentro de la app; no enviamos correos ni avisos al teléfono. Pueden tardar hasta una hora.",
        );
        expect(section?.querySelector("zx-reminders-section")).not.toBeNull();
    });
});
