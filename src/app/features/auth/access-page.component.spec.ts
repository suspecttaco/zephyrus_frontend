import { BreakpointObserver } from "@angular/cdk/layout";
import { TestBed } from "@angular/core/testing";
import { of } from "rxjs";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { AuthService } from "@app/core/auth";
import { ServerWake } from "@app/core/connection";
import { AccessPageComponent } from "./access-page.component";
import { query, queryInput, spacedText } from "@app/testing/dom";

const ensureAwake = vi.fn(() => Promise.resolve(false));

async function setup(url: string, phone = false) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "acceso", component: AccessPageComponent }]),
            { provide: BreakpointObserver, useValue: { observe: () => of({ matches: phone }) } },
            { provide: AuthService, useValue: { login: vi.fn(), register: vi.fn() } },
            { provide: ServerWake, useValue: { ensureAwake } },
        ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, AccessPageComponent);
    harness.detectChanges();
    const el = harness.routeNativeElement;
    if (!el) {
        throw new Error("sin elemento de ruta");
    }
    const router = TestBed.inject(Router);
    return {
        harness,
        el,
        router,
        tabs: () => [...el.querySelectorAll<HTMLButtonElement>('[role="tab"]')],
        panel: () => query(el, '[role="tabpanel"]'),
    };
}

describe("AccessPageComponent", () => {
    it("al abrir despierta el servidor una sola vez, sin avisar si falla", async () => {
        ensureAwake.mockClear();
        const { el, tabs, harness } = await setup("/acceso");
        tabs()[1]?.click();
        await harness.fixture.whenStable();
        expect(ensureAwake).toHaveBeenCalledTimes(1);
        expect(el.querySelector('[role="alert"]')).toBeNull();
    });

    it("calca la portada de escritorio: cabecera, propuesta, tarjetas, formulario y secciones", async () => {
        const { el, tabs, panel } = await setup("/acceso");
        expect(el.querySelector("h1")?.textContent.trim()).toBe(
            "Claridad editorial para tu dinero y los gastos que comparten en casa.",
        );
        expect([...el.querySelectorAll("zx-public-header nav a")].map((a) => a.textContent.trim())).toEqual([
            "Cómo funciona",
            "Privacidad",
            "Crear cuenta",
            "Iniciar sesión",
        ]);
        expect([...el.querySelectorAll("zx-feature-cards p")].map((p) => p.textContent.trim())).toEqual([
            "Tus tarjetas y saldos personales nunca son visibles para el grupo.",
            "Registra gastos del hogar, calcula quién debe a quién y liquida sin enredos.",
            "Anticipa fechas de pago, plazos y presupuestos antes del cierre.",
        ]);
        expect([...el.querySelectorAll("#como-funciona h3")].map((h) => h.textContent.trim())).toEqual([
            "Cuentas, tarjetas y pagos",
            "Grupos, balances y listas",
            "Presupuestos e inversiones",
        ]);
        expect(spacedText(query(el, "#privacidad"))).toContain("Solo tú decides qué gastos compartes en un grupo.");
        expect(spacedText(query(el, "footer"))).toContain("Zephyrus · Finanzas personales y del hogar");
        expect(tabs().map((tab) => tab.textContent.trim())).toEqual(["Iniciar sesión", "Crear cuenta"]);
        expect(panel().querySelector("h2")?.textContent.trim()).toBe("Bienvenido de vuelta");
        expect(panel().querySelector("zx-login-form")).not.toBeNull();
        expect(panel().querySelector("zx-register-form")).toBeNull();
    });

    it("bajo 768 px calca la portada móvil: textos, orden de las tarjetas y secciones propias", async () => {
        const { el, panel } = await setup("/acceso", true);
        expect([...el.querySelectorAll("zx-public-header nav a")].map((a) => a.textContent.trim())).toEqual([
            "Crear cuenta",
            "Iniciar sesión",
        ]);
        const order = [...el.querySelectorAll("h1, #acceso-card, zx-feature-cards")].map((node) => node.tagName);
        expect(order).toEqual(["H1", "SECTION", "ZX-FEATURE-CARDS"]);
        expect(el.querySelector("zx-feature-cards p")?.textContent.trim()).toBe(
            "Tus saldos, movimientos y compras a plazos permanecen solo para ti.",
        );
        expect([...el.querySelectorAll("#como-funciona h3")].map((h) => h.textContent.trim())).toEqual([
            "Tu espacio personal primero",
            "Gastos del hogar sin fricción",
            "Reportes y presupuestos claros",
        ]);
        expect(spacedText(query(el, "#privacidad"))).not.toContain("Solo tú decides");
        expect(queryInput(el, "input[autocomplete=current-password]").placeholder).toBe("Tu contraseña");
        expect(panel().textContent).toContain("Recomendado solo en dispositivos personales.");
        expect(panel().querySelector("button[type=submit] .material-symbols-outlined")?.textContent).toBe(
            "arrow_forward",
        );
    });

    it.each([false, true])(
        "?modo=registro va en la portada completa con la tarjeta en «Crear cuenta» (móvil: %s)",
        async (phone) => {
            const { el, tabs, panel } = await setup("/acceso?modo=registro&motivo=expirada", phone);
            expect(el.querySelectorAll("h1")).toHaveLength(1);
            expect(el.querySelector("h1")?.textContent).toContain("Claridad editorial");
            for (const selector of ["zx-feature-cards", "zx-landing-sections", "zx-public-header nav"]) {
                expect(el.querySelector(selector), selector).not.toBeNull();
            }
            expect(el.textContent).not.toContain("Volver a inicio");
            expect(tabs()[1]?.getAttribute("aria-selected")).toBe("true");
            expect(panel().querySelector("h2")?.textContent.trim()).toBe("Crear cuenta");
            expect(panel().textContent).toContain("Empieza a organizar tus cuentas privadas y los gastos de tu hogar.");
        },
    );

    it("la tarjeta no se recrea al cambiar de pestaña", async () => {
        const { harness, el, tabs } = await setup("/acceso");
        const card = query(el, "#acceso-card");
        tabs()[1]?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(query(el, "#acceso-card")).toBe(card);
    });

    it.each([
        [true, "?modo=registro", 1],
        [false, "?modo=registro", 0],
        [true, "", 0],
    ])("al llegar (móvil: %s, %j) desplaza hasta la tarjeta %i veces", async (phone, search, times) => {
        const scroll = vi.fn();
        Element.prototype.scrollIntoView = scroll;
        try {
            const { harness } = await setup(`/acceso${search}`, phone);
            await harness.fixture.whenStable();
            expect(scroll).toHaveBeenCalledTimes(times);
        } finally {
            Reflect.deleteProperty(Element.prototype, "scrollIntoView");
        }
    });

    it("«Iniciar sesión» de la cabecera vuelve a la pestaña de inicio conservando la consulta", async () => {
        const { harness, el, router } = await setup("/acceso?modo=registro&retorno=%2Fcuentas");
        const link = [...el.querySelectorAll<HTMLAnchorElement>("zx-public-header nav a")].find(
            (a) => a.textContent.trim() === "Iniciar sesión",
        );
        link?.click();
        await harness.fixture.whenStable();
        expect(router.url).toBe("/acceso?retorno=%2Fcuentas");
    });

    it("«Crear cuenta» de la cabecera abre el registro conservando la consulta", async () => {
        const { harness, el, router } = await setup("/acceso?retorno=%2Fcuentas");
        const link = [...el.querySelectorAll<HTMLAnchorElement>("zx-public-header nav a")].find(
            (a) => a.textContent.trim() === "Crear cuenta",
        );
        link?.click();
        await harness.fixture.whenStable();
        expect(router.url).toBe("/acceso?retorno=%2Fcuentas&modo=registro");
    });

    it("usa los tokens: fondo y tarjeta con borde, sin clases del mockup", async () => {
        const { el } = await setup("/acceso");
        expect(el.querySelector("div")?.classList.contains("bg-background")).toBe(true);
        const card = query(el, "#acceso-card");
        for (const cls of ["bg-surface", "border-outline-variant", "rounded-lg"]) {
            expect(card.classList.contains(cls), cls).toBe(true);
        }
        expect(el.innerHTML).not.toMatch(/(bg|text|border)-(light|dark)-/);
    });

    it("la página de acceso deja sitio al aviso de conexión sin tapar el formulario", async () => {
        const { el } = await setup("/acceso");
        expect(el.classList.contains("zx-below-banner-pad")).toBe(true);
        expect(el.querySelector(".zx-below-banner-min-h")).not.toBeNull();
    });

    it("las pestañas tienen role tablist/tab/tabpanel, aria-selected, aria-controls y 44 px", async () => {
        const { el, tabs, panel } = await setup("/acceso");
        expect(el.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe("Acceso a Zephyrus");
        expect(tabs().map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false"]);
        expect(tabs().map((tab) => tab.getAttribute("tabindex"))).toEqual(["0", "-1"]);
        for (const tab of tabs()) {
            expect(tab.getAttribute("aria-controls")).toBe(panel().id);
            expect(tab.classList.contains("md:min-h-9")).toBe(true);
            expect(tab.classList.contains("min-h-11")).toBe(true);
        }
        expect(panel().getAttribute("aria-labelledby")).toBe("tab-login");
    });

    it("?modo=registro muestra Crear cuenta", async () => {
        const { tabs, panel } = await setup("/acceso?modo=registro");
        expect(tabs().map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "true"]);
        expect(panel().querySelector("zx-register-form")).not.toBeNull();
        expect(panel().getAttribute("aria-labelledby")).toBe("tab-register");
    });

    it.each(["otro", "", "REGISTRO", "login"])("modo=%j cuenta como Iniciar sesión", async (modo) => {
        const { panel } = await setup(`/acceso?modo=${modo}`);
        expect(panel().querySelector("zx-login-form")).not.toBeNull();
    });

    it("al pulsar una pestaña reemplaza la entrada del historial, conserva retorno y motivo y actualiza la URL", async () => {
        const { harness, tabs, panel, router } = await setup("/acceso?retorno=%2Fcuentas&motivo=expirada");
        const spy = vi.spyOn(router, "navigate");
        tabs()[1]?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(spy).toHaveBeenCalledWith(
            [],
            expect.objectContaining({
                replaceUrl: true,
                queryParamsHandling: "merge",
                queryParams: { modo: "registro" },
            }),
        );
        expect(router.url).toBe("/acceso?retorno=%2Fcuentas&motivo=expirada&modo=registro");
        expect(panel().querySelector("zx-register-form")).not.toBeNull();
        tabs()[0]?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(router.url).toBe("/acceso?retorno=%2Fcuentas&motivo=expirada");
    });

    it("cambiar de pestaña vacía los errores y no conserva contraseñas", async () => {
        const { harness, el, tabs } = await setup("/acceso");
        el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
        for (let i = 0; i < 5; i++) {
            await Promise.resolve();
            harness.detectChanges();
        }
        expect(el.querySelector("form ul")).not.toBeNull();
        const password = queryInput(el, "input[autocomplete=current-password]");
        password.value = "secreta1";
        password.dispatchEvent(new Event("input"));
        tabs()[1]?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        tabs()[0]?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(el.querySelector("form ul")).toBeNull();
        expect(queryInput(el, "input[autocomplete=current-password]").value).toBe("");
    });

    it("las flechas, Home y End cambian de pestaña y enfocan la nueva", async () => {
        const { harness, el, tabs, router } = await setup("/acceso");
        document.body.append(el);
        const press = async (key: string) => {
            tabs()[0]?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
            await harness.fixture.whenStable();
            harness.detectChanges();
        };
        await press("ArrowRight");
        expect(router.url).toBe("/acceso?modo=registro");
        expect(document.activeElement).toBe(tabs()[1]);
        await press("ArrowLeft");
        expect(router.url).toBe("/acceso");
        expect(document.activeElement).toBe(tabs()[0]);
        await press("End");
        expect(router.url).toBe("/acceso?modo=registro");
        await press("Home");
        expect(router.url).toBe("/acceso");
        await press("a");
        expect(router.url).toBe("/acceso");
        el.remove();
    });

    it("el aviso warning aparece solo con motivo=expirada", async () => {
        const expired = await setup("/acceso?motivo=expirada");
        const alert = expired.el.querySelector("zx-alert[role=status]");
        expect(alert?.textContent).toContain("Tu sesión expiró. Inicia sesión de nuevo.");
        expect(alert?.classList.contains("bg-warning-container")).toBe(true);
    });

    it("motivo=terminada muestra el aviso de sesión ya no válida como role=status warning", async () => {
        const { el } = await setup("/acceso?motivo=terminada");
        const alert = el.querySelector("zx-alert[role=status]");
        expect(alert?.textContent).toContain(
            "Tu sesión ya no es válida: pudo cerrarse por inactividad o desde otro dispositivo. Inicia sesión de nuevo.",
        );
        expect(alert?.classList.contains("bg-warning-container")).toBe(true);
    });

    it.each(["", "?motivo=otra", "?motivo=EXPIRADA", "?motivo=TERMINADA"])("sin aviso con %j", async (query) => {
        const { el } = await setup(`/acceso${query}`);
        expect(el.querySelector("zx-alert[role=status]")).toBeNull();
    });

    it("el indicador desliza hacia la pestaña activa y no es accesible", async () => {
        const { harness, el, tabs } = await setup("/acceso");
        const indicator = query(el, '[data-testid="tab-indicator"]');
        expect(indicator.getAttribute("aria-hidden")).toBe("true");
        expect(indicator.classList.contains("transition-transform")).toBe(true);
        expect(indicator.style.translate).toMatch(/^0px/);
        tabs()[1]?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(indicator.style.translate).toContain("calc(100% + 4px)");
        expect(tabs()[1]?.classList.contains("text-primary")).toBe(true);
        expect(indicator.classList).toContain("h-0.5");
    });

    it("sin cambio previo el panel no anima; al ir a Crear cuenta entra hacia la derecha", async () => {
        const { harness, el, tabs, panel } = await setup("/acceso");
        expect(query(panel(), ".zx-pane").className).toBe("zx-pane");
        tabs()[1]?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(panel().querySelectorAll(".zx-pane").length).toBe(1);
        expect(query(panel(), ".zx-pane").classList.contains("zx-pane-in-forward")).toBe(true);
        tabs()[0]?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(query(el, ".zx-pane").classList.contains("zx-pane-in-backward")).toBe(true);
    });

    it("tras el cambio solo queda un panel y un único campo de contraseña", async () => {
        const { harness, el, tabs, panel } = await setup("/acceso");
        tabs()[1]?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(el.querySelectorAll('[role="tabpanel"]').length).toBe(1);
        expect(panel().querySelector("zx-login-form")).toBeNull();
        expect(el.querySelectorAll("zx-register-form").length).toBe(1);
        expect(el.querySelectorAll("[inert]").length).toBe(0);
    });

    it("«¿Olvidaste tu contraseña?» abre el panel de recuperación sin pestañas y conserva el correo", async () => {
        const { el, harness, router } = await setup("/acceso");
        const email = queryInput(el, 'input[type="email"]');
        email.value = "ana@example.com";
        email.dispatchEvent(new Event("input"));
        [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "¿Olvidaste tu contraseña?")?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(router.url).toBe("/acceso?modo=recuperar");
        expect(el.querySelector('[role="tablist"]')).toBeNull();
        expect(el.querySelector("#recover-title")?.textContent.trim()).toBe("Recupera tu contraseña");
        expect(queryInput(el, 'zx-recover-form input[type="email"]').value).toBe("ana@example.com");
        [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Volver a iniciar sesión")?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(router.url).toBe("/acceso");
        expect(queryInput(el, 'zx-login-form input[type="email"]').value).toBe("ana@example.com");
    });

    it("motivo=restablecida confirma el cambio y el pie enlaza privacidad y condiciones", async () => {
        const { el } = await setup("/acceso?motivo=restablecida");
        expect(spacedText(query(el, "zx-alert"))).toContain("Contraseña cambiada. Inicia sesión con la nueva.");
        const hrefs = [...el.querySelectorAll("footer zx-legal-links a")].map((a) => a.getAttribute("href"));
        expect(hrefs).toEqual(["/privacidad.html", "/terminos.html"]);
    });
});
