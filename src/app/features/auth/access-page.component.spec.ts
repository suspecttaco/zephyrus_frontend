import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { AuthService } from "@app/core/auth";
import { AccessPageComponent } from "./access-page.component";
import { query, queryInput } from "@app/testing/dom";

async function setup(url: string) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "acceso", component: AccessPageComponent }]),
            { provide: AuthService, useValue: { login: vi.fn(), register: vi.fn() } },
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
    it("muestra marca, lema, pestañas, formulario de entrada y sin pie", async () => {
        const { el, tabs, panel } = await setup("/acceso");
        expect(el.querySelector("h1")?.textContent).toBe("Zephyrus");
        expect(el.querySelector('[data-testid="brand-icon"]')?.textContent).toBe("account_balance_wallet");
        expect(el.textContent).toContain("Finanzas personales y compartidas para familias y compañeros de vivienda.");
        expect(tabs().map((tab) => tab.textContent.trim())).toEqual(["Iniciar sesión", "Crear cuenta"]);
        expect(panel().querySelector("zx-login-form")).not.toBeNull();
        expect(panel().querySelector("zx-register-form")).toBeNull();
        expect(el.querySelector("footer")).toBeNull();
        expect(el.textContent).not.toContain("Pesos mexicanos");
    });

    it("usa los tokens de la maqueta: fondo, tarjeta de max-w-md con borde y radio", async () => {
        const { el } = await setup("/acceso");
        expect(el.querySelector("div")?.classList.contains("bg-background")).toBe(true);
        const card = query(el, "main > div");
        for (const cls of ["max-w-md", "bg-surface", "border-outline-variant", "rounded"]) {
            expect(card.classList.contains(cls), cls).toBe(true);
        }
        expect(el.innerHTML).not.toMatch(/light-|dark-/);
    });

    it("la página de acceso deja sitio al aviso de conexión sin tapar el formulario", async () => {
        const { el } = await setup("/acceso");
        expect(el.classList.contains("zx-below-banner-pad")).toBe(true);
        expect(el.querySelector(".zx-below-banner-min-h")).not.toBeNull();
    });

    it("las pestañas tienen role tablist/tab/tabpanel, aria-selected, aria-controls y 44 px", async () => {
        const { el, tabs, panel } = await setup("/acceso");
        expect(el.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe("Modo de acceso");
        expect(tabs().map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false"]);
        expect(tabs().map((tab) => tab.getAttribute("tabindex"))).toEqual(["0", "-1"]);
        for (const tab of tabs()) {
            expect(tab.getAttribute("aria-controls")).toBe(panel().id);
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
        expect(el.querySelector("ul")).not.toBeNull();
        const password = queryInput(el, "input[autocomplete=current-password]");
        password.value = "secreta1";
        password.dispatchEvent(new Event("input"));
        tabs()[1]?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        tabs()[0]?.click();
        await harness.fixture.whenStable();
        harness.detectChanges();
        expect(el.querySelector("ul")).toBeNull();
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
});
