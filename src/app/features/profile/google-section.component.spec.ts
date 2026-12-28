import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { NOW, TIME_ZONE, ToastService } from "@app/shared";
import { fakeAuthMethods, WITH_PASSWORD, WITHOUT_PASSWORD } from "@app/testing/auth-methods";
import { query, spacedText } from "@app/testing/dom";
import { fakeGoogle } from "@app/testing/google";
import { GoogleSectionComponent } from "./google-section.component";

const LINKED = { ...WITHOUT_PASSWORD, hasPassword: true };

async function setup(value = WITH_PASSWORD, available = true, url = "/perfil") {
    const methods = fakeAuthMethods(value);
    const google = fakeGoogle(available);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "perfil", component: GoogleSectionComponent }]),
            { provide: NOW, useValue: () => new Date("2026-12-27T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
            methods.provider,
            ...google.providers,
        ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
    harness.detectChanges();
    const el = harness.routeNativeElement;
    if (!el) {
        throw new Error("sin elemento de ruta");
    }
    const toasts = () =>
        TestBed.inject(ToastService)
            .toasts()
            .map((toast) => [toast.variant, toast.message]);
    return { el, harness, methods, google, toasts, router: TestBed.inject(Router) };
}

describe("GoogleSectionComponent", () => {
    it("sin vínculo y con Google disponible ofrece «Vincular Google»", async () => {
        const { el, google } = await setup();
        expect(google.load).toHaveBeenCalled();
        expect(query(el, "h3").textContent.trim()).toBe("Google");
        expect(el.textContent).toContain("Entra con tu cuenta de Google además de tu contraseña.");
        const link = query(el, "a");
        expect(spacedText(link)).toBe("Vincular Google");
        expect(link.getAttribute("href")).toBe("/perfil(modal:vincular-google)");
    });

    it("sin vínculo y sin Google no muestra nada", async () => {
        const { el } = await setup(WITH_PASSWORD, false);
        expect(el.textContent.trim()).toBe("");
    });

    it("con vínculo muestra el correo, la fecha y «Desvincular Google»", async () => {
        const { el } = await setup(LINKED);
        expect(query(el, "h3").textContent.trim()).toBe("Google vinculado");
        expect(el.textContent).toContain("ana@gmail.com");
        expect(el.textContent).toContain("Vinculado el 4 dic 2026");
        expect(query(el, "a").getAttribute("href")).toBe("/perfil(modal:desvincular-google)");
        expect(el.textContent).not.toContain("no está disponible");
    });

    it("con vínculo y Google apagado lo explica y deja desvincular", async () => {
        const { el } = await setup(LINKED, false);
        expect(el.textContent).toContain("El acceso con Google no está disponible ahora.");
        expect(spacedText(query(el, "a"))).toBe("Desvincular Google");
    });

    it("al desvincular conserva el mismo enlace, que recibe el foco al cerrar la ventana", async () => {
        const { el, methods, harness } = await setup(LINKED);
        const link = query(el, "a");
        methods.googleUnlinked();
        harness.detectChanges();
        expect(query(el, "a")).toBe(link);
        expect(spacedText(link)).toBe("Vincular Google");
    });

    it.each([
        ["vinculada", "success", "Vinculaste tu cuenta de Google."],
        ["google_en_uso", "error", "Esa cuenta de Google ya está vinculada a otra cuenta de Zaldeo."],
        ["sesion_no_valida", "warning", "Tu sesión cambió mientras estabas en Google. Vuelve a intentarlo."],
        ["cuenta_ya_vinculada", "warning", "Tu cuenta ya tiene otro Google vinculado. Desvincúlalo primero."],
        ["cancelado", "info", "Cancelaste la vinculación."],
        ["google_fallo", "error", "No pudimos vincular Google. Inténtalo de nuevo."],
        ["correo_no_verificado", "error", "Google no ha verificado ese correo."],
        ["demasiados_intentos", "warning", "Demasiados intentos con Google. Espera unos minutos."],
        ["toString", "error", "No pudimos vincular Google. Inténtalo de nuevo."],
        ["https://otro.test", "error", "No pudimos vincular Google. Inténtalo de nuevo."],
    ])("vuelta ?google=%s: avisa, relee los métodos y limpia la URL", async (code, variant, message) => {
        const url = `/perfil?hogar=h1&google=${encodeURIComponent(code)}`;
        const { toasts, methods, router } = await setup(WITH_PASSWORD, true, url);
        expect(toasts()).toEqual([[variant, message]]);
        expect(methods.refresh).toHaveBeenCalledTimes(1);
        expect(router.url).toBe("/perfil?hogar=h1");
    });
});
