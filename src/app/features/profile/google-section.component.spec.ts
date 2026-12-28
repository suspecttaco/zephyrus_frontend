import { BreakpointObserver } from "@angular/cdk/layout";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { ToastService } from "@app/shared";
import { fakeAuthMethods, WITH_PASSWORD, WITHOUT_PASSWORD } from "@app/testing/auth-methods";
import { query, spacedText } from "@app/testing/dom";
import { fakeGoogle } from "@app/testing/google";
import { of } from "rxjs";
import { GoogleSectionComponent } from "./google-section.component";

const LINKED = { ...WITHOUT_PASSWORD, hasPassword: true };

async function setup(value = WITH_PASSWORD, available = true, url = "/perfil", phone = false) {
    const methods = fakeAuthMethods(value);
    const google = fakeGoogle(available);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "perfil", component: GoogleSectionComponent }]),
            { provide: BreakpointObserver, useValue: { observe: () => of({ matches: phone }) } },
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
    const detail = (el: HTMLElement) => query(el, "[data-testid=google-detail]").textContent.trim();
    const badge = (el: HTMLElement) => query(el, "[data-testid=google-badge]").textContent.trim();
    const DESCRIPTION = "Conecta tu cuenta de Google para iniciar sesión con un clic sin escribir tu contraseña.";

    it("sin vínculo: tarjeta propia, «No vinculada» y «Vincular con Google»", async () => {
        const { el, google } = await setup();
        expect(google.load).toHaveBeenCalled();
        expect(query(el, "h2").textContent.trim()).toBe("Cuentas vinculadas");
        expect(el.textContent).toContain(DESCRIPTION);
        expect(query(el, "h3").textContent.trim()).toBe("Google");
        expect(badge(el)).toBe("No vinculada");
        expect(detail(el)).toBe("Sin cuenta de Google conectada");
        expect(el.textContent).toContain(
            "Sirve para entrar con un clic sin escribir tu contraseña y mantener tu acceso sincronizado.",
        );
        const link = query(el, "a");
        expect(spacedText(link)).toBe("Vincular con Google");
        expect(link.getAttribute("href")).toBe("/perfil(modal:vincular-google)");
        expect(el.querySelector("button")).toBeNull();
    });

    it("bajo 768 px usa el texto del mockup móvil", async () => {
        const { el } = await setup(WITH_PASSWORD, true, "/perfil", true);
        expect(el.textContent).toContain(
            "Conecta tu cuenta de Google para entrar con un clic sin escribir tu contraseña.",
        );
        expect(el.textContent).not.toContain(DESCRIPTION);
    });

    it("sin vínculo y sin Google no muestra nada", async () => {
        const { el } = await setup(WITH_PASSWORD, false);
        expect(el.textContent.trim()).toBe("");
    });

    it("con vínculo y contraseña: «Vinculada», el correo sin fecha y «Desvincular»", async () => {
        const { el } = await setup(LINKED);
        expect(badge(el)).toBe("Vinculada");
        expect(detail(el)).toBe("ana@gmail.com");
        expect(el.textContent).not.toContain("Vinculado el");
        expect(el.textContent).toContain("Si desvinculas Google, seguirás pudiendo entrar con tu correo y contraseña.");
        const link = query(el, "a");
        expect(spacedText(link)).toBe("Desvincular");
        expect(link.getAttribute("href")).toBe("/perfil(modal:desvincular-google)");
        expect(el.textContent).not.toContain("no está disponible");
    });

    it("sin contraseña: «Crear contraseña» junto a «Desvincular» deshabilitado", async () => {
        const { el } = await setup(WITHOUT_PASSWORD);
        expect(detail(el)).toBe("ana@gmail.com · Sin contraseña");
        const link = query(el, "a");
        expect(spacedText(link)).toBe("Crear contraseña");
        expect(link.getAttribute("href")).toBe("/perfil(modal:contrasena)");
        const unlink = query(el, "button") as HTMLButtonElement;
        expect(unlink.textContent.trim()).toBe("Desvincular");
        expect(unlink.disabled).toBe(true);
        const hint = el.querySelector(`#${unlink.getAttribute("aria-describedby") ?? ""}`);
        expect(hint?.textContent.trim()).toBe(
            "Tu cuenta fue creada con Google y aún no tiene contraseña. Crea una contraseña antes de desvincular Google para no perder el acceso.",
        );
    });

    it("con vínculo y Google apagado lo explica y deja desvincular", async () => {
        const { el } = await setup(LINKED, false);
        expect(el.textContent).toContain("El acceso con Google no está disponible ahora.");
        expect(spacedText(query(el, "a"))).toBe("Desvincular");
    });

    it("al desvincular conserva el mismo enlace, que recibe el foco al cerrar la ventana", async () => {
        const { el, methods, harness } = await setup(LINKED);
        const link = query(el, "a");
        methods.googleUnlinked();
        harness.detectChanges();
        expect(query(el, "a")).toBe(link);
        expect(spacedText(link)).toBe("Vincular con Google");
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
