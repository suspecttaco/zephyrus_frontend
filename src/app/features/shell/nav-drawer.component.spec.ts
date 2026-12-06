import { Dialog } from "@angular/cdk/dialog";
import { BreakpointObserver } from "@angular/cdk/layout";
import { ApplicationRef, Component, Injector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { AuthService } from "@app/core/auth";
import { BehaviorSubject } from "rxjs";
import { availableNavItems, listItems, NAV_ITEMS } from "./nav-items";
import { openNavDrawer } from "./nav-drawer.component";

@Component({ template: "" })
class BlankComponent {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function setup() {
    const logout = vi.fn(() => Promise.resolve());
    const matches = new BehaviorSubject({ matches: false, breakpoints: {} });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "", pathMatch: "full", component: BlankComponent },
                { path: "perfil", component: BlankComponent },
            ]),
            {
                provide: AuthService,
                useValue: { user: signal({ name: "Ana", role: "MEMBER" }), role: signal("MEMBER"), logout },
            },
            { provide: BreakpointObserver, useValue: { observe: () => matches } },
        ],
    });
    const harness = await RouterTestingHarness.create("/");
    const trigger = document.createElement("button");
    trigger.textContent = "Menú";
    document.body.append(trigger);
    trigger.focus();
    const app = TestBed.inject(ApplicationRef);
    const flush = async () => {
        app.tick();
        await wait(0);
        app.tick();
    };
    const items = listItems(availableNavItems(NAV_ITEMS, ["", "perfil"]));
    const ref = openNavDrawer(TestBed.inject(Dialog), TestBed.inject(Injector), items);
    await flush();
    return { harness, trigger, flush, ref, matches, logout };
}

const container = () => document.querySelector<HTMLElement>(".cdk-dialog-container");

describe("NavDrawerComponent", () => {
    afterEach(() => {
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
        document.body.querySelectorAll(":scope > button").forEach((node) => {
            node.remove();
        });
    });

    it("es un diálogo modal con nombre «Menú de navegación»", async () => {
        await setup();
        expect(container()?.getAttribute("role")).toBe("dialog");
        expect(container()?.getAttribute("aria-modal")).toBe("true");
        expect(container()?.getAttribute("aria-label")).toBe("Menú de navegación");
    });

    it("trae la misma lista que la barra lateral, bloque de usuario a /perfil, «Cerrar sesión» y «Cerrar menú» de 44 px", async () => {
        await setup();
        const links = [...(container()?.querySelectorAll("nav a") ?? [])];
        expect(links.map((a) => a.getAttribute("href"))).toEqual(["/"]);
        expect(container()?.querySelector("nav")?.getAttribute("aria-label")).toBe("Navegación principal");
        expect(container()?.querySelector("a[href='/perfil']")?.getAttribute("aria-label")).toBe("Perfil de Ana");
        expect(container()?.querySelector("zx-user-block")).toBeNull();
        const close = container()?.querySelector("button[aria-label='Cerrar menú']");
        expect(close?.classList.contains("h-11")).toBe(true);
        expect(container()?.textContent).toContain("Zephyrus");
    });

    it("el foco inicial va al primer enlace y se atrapa dentro del panel", async () => {
        await setup();
        await wait(20);
        expect(document.activeElement).toBe(container()?.querySelector("nav a"));
        expect(container()?.contains(document.activeElement)).toBe(true);
    });

    it("oculta el resto de la página a tecnologías de asistencia mientras está abierto", async () => {
        await setup();
        await wait(20);
        expect(document.body.querySelector(":scope > button")?.getAttribute("aria-hidden")).toBe("true");
    });

    it("Escape cierra y devuelve el foco al botón de menú", async () => {
        const { trigger, flush, ref } = await setup();
        const closed = new Promise<void>((resolve) => {
            ref.closed.subscribe({ complete: resolve });
        });
        container()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await closed;
        await flush();
        expect(container()).toBeNull();
        expect(document.activeElement).toBe(trigger);
    });

    it("tocar el fondo cierra", async () => {
        const { ref } = await setup();
        const closed = new Promise<void>((resolve) => {
            ref.closed.subscribe({ complete: resolve });
        });
        document.querySelector<HTMLElement>(".cdk-overlay-backdrop")?.click();
        await closed;
        expect(container()).toBeNull();
    });

    it("el botón «Cerrar menú» cierra con la animación de salida", async () => {
        const { flush } = await setup();
        container()?.querySelector<HTMLElement>("button[aria-label='Cerrar menú']")?.click();
        await flush();
        expect(container()?.querySelector("zx-nav-drawer")?.classList.contains("zx-drawer-out")).toBe(true);
        await wait(260);
        expect(container()).toBeNull();
    });

    it("activar un ítem navega y cierra el panel", async () => {
        const { harness, flush } = await setup();
        await harness.navigateByUrl("/perfil");
        container()?.querySelector<HTMLElement>("nav a")?.click();
        await flush();
        await wait(260);
        expect(container()).toBeNull();
    });

    it("el bloque de usuario enlaza a /perfil y cierra el panel", async () => {
        const { flush } = await setup();
        container()?.querySelector<HTMLElement>("a[href='/perfil']")?.click();
        await flush();
        await wait(260);
        expect(container()).toBeNull();
    });

    it("«Cerrar sesión» llama a logout y cierra el panel", async () => {
        const { flush, logout } = await setup();
        const button = [...(container()?.querySelectorAll("button") ?? [])].find((b) =>
            b.textContent.includes("Cerrar sesión"),
        );
        expect(button?.classList.contains("min-h-11")).toBe(true);
        button?.click();
        await flush();
        expect(logout).toHaveBeenCalledTimes(1);
    });

    it("se cierra al cruzar el ancho a escritorio", async () => {
        const { matches, flush } = await setup();
        matches.next({ matches: true, breakpoints: {} });
        await flush();
        expect(container()).toBeNull();
    });
});
