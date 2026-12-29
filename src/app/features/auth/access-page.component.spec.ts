import { BreakpointObserver } from "@angular/cdk/layout";
import { TestBed } from "@angular/core/testing";
import { of } from "rxjs";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { AuthService } from "@app/core/auth";
import { ServerWake } from "@app/core/connection";
import { AccessPageComponent } from "./access-page.component";
import { query, queryInput, spacedText } from "@app/testing/dom";
import { fakeGoogle } from "@app/testing/google";

const ensureAwake = vi.fn(() => Promise.resolve(false));

async function setup(url: string, phone = false, google = fakeGoogle()) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "acceso", component: AccessPageComponent }]),
            { provide: BreakpointObserver, useValue: { observe: () => of({ matches: phone }) } },
            { provide: AuthService, useValue: { login: vi.fn(), register: vi.fn() } },
            { provide: ServerWake, useValue: { ensureAwake } },
            ...google.providers,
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
    it.each([false, true])("ofrece «Tengo un código de invitación» hacia /invitacion (móvil: %s)", async (phone) => {
        const { el } = await setup("/acceso", phone);
        const link = [...el.querySelectorAll("a")].find((item) => item.textContent.trim().startsWith("Tengo un"));
        expect(link?.textContent.trim()).toBe("Tengo un código de invitación");
        expect(link?.getAttribute("href")).toBe("/invitacion");
        expect(el.textContent).not.toContain("Al entrar verás tu invitación.");
    });

    it("con retorno=/invitacion avisa de que al entrar verá su invitación", async () => {
        const { el } = await setup("/acceso?retorno=%2Finvitacion");
        expect(el.textContent).toContain("Al entrar verás tu invitación.");
    });

    it("al abrir despierta el servidor una sola vez, sin avisar si falla", async () => {
        ensureAwake.mockClear();
        const { el, tabs, harness } = await setup("/acceso");
        tabs()[1]?.click();
        await harness.fixture.whenStable();
        expect(ensureAwake).toHaveBeenCalledTimes(1);
        expect(el.querySelector('[role="alert"]')).toBeNull();
    });

    it.each([false, true])("calca la portada Zaldeo con los mismos textos en todo ancho (móvil: %s)", async (phone) => {
        const { el, tabs, panel } = await setup("/acceso", phone);
        expect(el.querySelector("h1")?.textContent.replace(/\s+/g, " ").trim()).toBe("Cuentas claras, hogar en calma.");
        expect(query(el, "h1 .zxa-calm").textContent.trim()).toBe("hogar en calma.");
        expect(spacedText(query(el, ".zxa-badge"))).toContain("Dos partes en equilibrio · Finanzas del hogar");
        expect(spacedText(query(el, ".zxa-lead"))).toBe(
            "Mantén tus cuentas personales en privado y organiza los gastos que compartes en casa. Cada número explica quién pagó, cuánto toca y cómo quedar a mano sin enredos.",
        );
        expect([...el.querySelectorAll("zx-feature-cards h2")].map((h) => h.textContent.trim())).toEqual([
            "Cuentas privadas",
            "Balanza justa",
            "Cortes serenos",
        ]);
        expect([...el.querySelectorAll("zx-feature-cards p")].map((p) => p.textContent.trim())).toEqual([
            "Tus saldos y tarjetas personales nunca se mezclan ni se muestran al grupo.",
            "Divide por partes iguales o porcentajes y liquida diferencias en un paso.",
            "Anticipa fechas de corte, compras a plazos y límites antes de fin de mes.",
        ]);
        const order = [...el.querySelectorAll("h1, zx-balance-preview, zx-feature-cards, #acceso-card")].map(
            (node) => node.tagName,
        );
        expect(order).toEqual(["H1", "ZX-BALANCE-PREVIEW", "ZX-FEATURE-CARDS", "SECTION"]);
        expect(tabs().map((tab) => tab.textContent.trim())).toEqual(["Iniciar sesión", "Crear cuenta"]);
        expect(panel().querySelector("h2")?.textContent.trim()).toBe("Bienvenido a Zaldeo");
        expect(spacedText(panel())).toContain("Ingresa con tu correo para revisar tus cuentas y saldos.");
        expect(queryInput(el, "input[autocomplete=username]").placeholder).toBe("tu@correo.com");
        expect(queryInput(el, "input[autocomplete=current-password]").placeholder).toBe("••••••••");
        expect(spacedText(panel())).toContain("Déjala sin marcar si el equipo es de uso compartido.");
        expect(query(panel(), "button[type=submit]").textContent.trim()).toBe("Entrar a Zaldeo");
    });

    it("la muestra de la balanza es fija, con nombre accesible y leyendas que no dependen del color", async () => {
        const { el } = await setup("/acceso");
        const preview = query(el, "zx-balance-preview");
        const bar = query(preview, '[role="img"]');
        expect(bar.getAttribute("aria-label")).toBe("Tu aportación: 58%. Contraparte: 42%");
        expect([...bar.querySelectorAll("[title]")].map((part) => part.getAttribute("title"))).toEqual([
            "Tu aportación: 58%",
            "Contraparte: 42%",
        ]);
        expect(query(bar, ".fill").classList.contains("zx-bar-fill")).toBe(true);
        for (const text of [
            "Balanza del mes · Casa Centro",
            "A favor +$1,450.00",
            "Tu parte: $5,800.00",
            "Grupo: $4,350.00",
        ]) {
            expect(spacedText(preview), text).toContain(text);
        }
        expect(preview.querySelector("zx-brand-mark svg")?.getAttribute("width")).toBe("20");
    });

    it("la cabecera lleva la marca con su nombre accesible y los enlaces de sección y de acceso", async () => {
        const { el } = await setup("/acceso");
        const brand = query(el, "zx-public-header a.brand");
        expect(brand.getAttribute("aria-label")).toBe("Zaldeo Inicio");
        expect(brand.textContent.trim()).toBe("Zaldeo");
        expect(brand.querySelector("zx-brand-mark svg")?.getAttribute("width")).toBe("30");
        expect([...el.querySelectorAll("zx-public-header nav a")].map((a) => a.textContent.trim())).toEqual([
            "Cómo funciona",
            "Equilibrio",
            "Privacidad",
            "Crear cuenta",
            "Iniciar sesión",
        ]);
    });

    it.each([
        ["Cómo funciona", "como-funciona"],
        ["Equilibrio", "equilibrio"],
        ["Privacidad", "privacidad"],
    ])("«%s» desplaza y enfoca su sección sin cambiar la URL", async (label, id) => {
        const scroll = vi.fn();
        Element.prototype.scrollIntoView = scroll;
        const { el, router } = await setup("/acceso?retorno=%2Fcuentas");
        document.body.append(el);
        try {
            [...el.querySelectorAll<HTMLAnchorElement>("zx-public-header nav a")]
                .find((a) => a.textContent.trim() === label)
                ?.click();
            expect(document.activeElement?.id).toBe(id);
            expect(scroll).toHaveBeenCalledTimes(1);
            expect(router.url).toBe("/acceso?retorno=%2Fcuentas");
        } finally {
            el.remove();
            Reflect.deleteProperty(Element.prototype, "scrollIntoView");
        }
    });

    it("tiene los tres pasos, la voz de marca, la privacidad y el pie", async () => {
        const { el } = await setup("/acceso");
        expect(query(el, "#como-funciona h2").textContent.trim()).toBe("Diseñado para la convivencia real");
        expect([...el.querySelectorAll("#como-funciona article > span")].map((n) => n.textContent.trim())).toEqual([
            "01 · PRIVADO",
            "02 · BALANZA DUAL",
            "03 · VISIÓN",
        ]);
        expect([...el.querySelectorAll("#como-funciona h3")].map((h) => h.textContent.trim())).toEqual([
            "Cuentas, tarjetas y pagos",
            "Grupos, saldos y listas",
            "Presupuestos e inversiones",
        ]);
        expect(spacedText(query(el, "#como-funciona"))).toContain("sigue las inversiones del hogar");
        const voice = query(el, "#equilibrio");
        expect(spacedText(voice)).toContain("Voz de marca · Clara, serena, justa");
        expect(query(voice, "h2").textContent.trim()).toBe("Sin jerga bancaria ni alarmas estridentes.");
        expect([...voice.querySelectorAll("li")].map(spacedText)).toEqual([
            "100% Privacidad individual",
            "2 vías Saldo en equilibrio",
            "1 clic Para quedar a mano",
        ]);
        expect(query(voice, "zx-brand-mark").classList.contains("inverted")).toBe(true);
        expect(spacedText(query(el, "#privacidad"))).toContain(
            "Cada cuenta nueva inicia con rol de Miembro y tú decides si tu sesión se mantiene.",
        );
        expect(query(el, "#privacidad a").textContent.trim()).toBe("Crear cuenta gratis");
        expect(spacedText(query(el, "footer"))).toContain("Zaldeo · Dos partes en equilibrio");
        const sections = [...el.querySelectorAll("main ~ zx-landing-sections section, footer")].map((n) => n.id);
        expect(sections).toEqual(["como-funciona", "equilibrio", "privacidad", ""]);
        for (const id of ["como-funciona", "equilibrio", "privacidad"]) {
            expect(query(el, `#${id}`).classList.contains("zx-content-in"), id).toBe(true);
        }
    });

    it.each([false, true])(
        "?modo=registro va en la portada completa con la tarjeta en «Crear cuenta» (móvil: %s)",
        async (phone) => {
            const { el, tabs, panel } = await setup("/acceso?modo=registro&motivo=expirada", phone);
            expect(el.querySelectorAll("h1")).toHaveLength(1);
            expect(el.querySelector("h1")?.textContent).toContain("Cuentas claras,");
            for (const selector of ["zx-feature-cards", "zx-landing-sections", "zx-public-header nav"]) {
                expect(el.querySelector(selector), selector).not.toBeNull();
            }
            expect(el.textContent).not.toContain("Volver a inicio");
            expect(tabs()[1]?.getAttribute("aria-selected")).toBe("true");
            expect(panel().querySelector("h2")?.textContent.trim()).toBe("Crea tu cuenta en Zaldeo");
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
        expect(el.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe("Acceso a Zaldeo");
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

describe("AccessPageComponent: Google", () => {
    it("consulta la disponibilidad al abrir y «Recuperar» no ofrece el botón", async () => {
        const google = fakeGoogle(true);
        const { el, harness } = await setup("/acceso?modo=recuperar", false, google);
        await harness.fixture.whenStable();
        expect(google.load).toHaveBeenCalled();
        expect(el.querySelector("zx-google-button")).toBeNull();
    });

    it.each([
        ["/acceso", true, "Ingresa con Google o con tu correo para revisar tus cuentas y saldos."],
        ["/acceso", false, "Ingresa con tu correo para revisar tus cuentas y saldos."],
        [
            "/acceso?modo=registro",
            true,
            "Empieza con Google o con tu correo para organizar tus cuentas y las de tu hogar.",
        ],
        ["/acceso?modo=registro", false, "Empieza a organizar tus cuentas privadas y los gastos de tu hogar."],
    ])("en %s con Google=%s el subtítulo es «%s»", async (url, available, lead) => {
        const { el, harness } = await setup(url, false, fakeGoogle(available));
        await harness.fixture.whenStable();
        expect(el.querySelector("#access-panel h2 + p")?.textContent.trim()).toBe(lead);
    });

    it.each([
        ["cancelado", "status", "Cancelaste el acceso con Google."],
        ["sesion_expirada", "status", "La solicitud a Google venció. Inténtalo de nuevo."],
        ["google_fallo", "alert", "No pudimos entrar con Google. Inténtalo de nuevo o usa tu contraseña."],
        [
            "correo_no_verificado",
            "alert",
            "Google no ha verificado ese correo. Verifícalo en tu cuenta de Google o usa correo y contraseña.",
        ],
        [
            "cuenta_existente",
            "status",
            "Ya existe una cuenta con ese correo. Entra con tu contraseña (o recupérala) y vincula Google desde tu Perfil.",
        ],
        [
            "cuenta_ya_vinculada",
            "status",
            "La cuenta con ese correo está vinculada a otra cuenta de Google. Elige esa o entra con tu contraseña.",
        ],
        ["demasiados_intentos", "status", "Demasiados intentos con Google. Espera unos minutos."],
        ["sin_sesion", "alert", "No pudimos abrir tu sesión. Inténtalo de nuevo."],
    ])("aviso google-%s con rol %s", async (code, role, text) => {
        const { el, harness } = await setup(`/acceso?aviso=google-${code}`);
        await harness.fixture.whenStable();
        const alert = query(el, "#acceso-card zx-alert");
        expect(alert.getAttribute("role")).toBe(role);
        expect(alert.textContent).toContain(text);
        const announced = query(el, "[data-testid=access-announcement]").textContent.trim();
        expect(announced).toBe(role === "status" ? text : "");
    });

    it("quita el aviso de Google de la URL sin ocultarlo, también al cambiar de pestaña", async () => {
        const { el, harness, router, tabs } = await setup("/acceso?retorno=%2Fcuentas&aviso=google-cancelado");
        await harness.fixture.whenStable();
        expect(router.url).toBe("/acceso?retorno=%2Fcuentas");
        tabs()[1]?.click();
        await harness.fixture.whenStable();
        expect(router.url).toBe("/acceso?retorno=%2Fcuentas&modo=registro");
        expect(query(el, "#acceso-card zx-alert").textContent).toContain("Cancelaste el acceso con Google.");
    });

    it.each(["google-otro", "google-toString", "cancelado"])(
        "un aviso desconocido (%s) no muestra nada",
        async (aviso) => {
            const { el } = await setup(`/acceso?aviso=${aviso}`);
            expect(el.querySelector("#acceso-card zx-alert")).toBeNull();
        },
    );
});
