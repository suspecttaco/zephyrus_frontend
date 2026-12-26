import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { RegisterMenuComponent } from "./register-menu.component";

@Component({ imports: [RegisterMenuComponent], template: `<zx-register-menu />` })
class HostComponent {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function setup(role: GlobalRole = "MEMBER") {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "cuentas", children: [] },
                { path: "movimiento/nuevo", outlet: "modal", children: [] },
                { path: "compras/nueva", outlet: "modal", children: [] },
                { path: "pago-recurrente/nuevo", outlet: "modal", children: [] },
                { path: "deuda-personal/nueva", outlet: "modal", children: [] },
                { path: "gasto-grupo/nuevo", outlet: "modal", children: [] },
            ]),
            { provide: AuthService, useValue: { role: signal(role) } },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const app = TestBed.inject(ApplicationRef);
    const flush = async () => {
        app.tick();
        await wait(0);
        app.tick();
    };
    await flush();
    return { root: fixture.nativeElement as HTMLElement, flush };
}

const panel = () => document.querySelector<HTMLElement>("[data-popover-panel]");

describe("RegisterMenuComponent", () => {
    afterEach(() => {
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
        document.body.replaceChildren();
    });

    it("«Registrar» es un botón primario de 44 px que abre un menú de cinco acciones y enfoca la primera", async () => {
        const { root, flush } = await setup();
        const button = root.querySelector("button");
        expect(button?.textContent.replace("add", "").trim()).toBe("Registrar");
        expect(button?.classList.contains("bg-primary")).toBe(true);
        expect(button?.classList.contains("min-h-11")).toBe(true);
        expect(button?.getAttribute("aria-haspopup")).toBe("dialog");
        expect(button?.getAttribute("aria-expanded")).toBe("false");
        button?.click();
        await flush();
        expect(button?.getAttribute("aria-expanded")).toBe("true");
        expect([...(panel()?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"))).toEqual([
            "/(modal:movimiento/nuevo)",
            "/(modal:compras/nueva)",
            "/(modal:pago-recurrente/nuevo)",
            "/(modal:deuda-personal/nueva)",
            "/(modal:gasto-grupo/nuevo)",
        ]);
        expect(document.activeElement?.getAttribute("href")).toBe("/(modal:movimiento/nuevo)");
    });

    it("activar una acción navega y cierra el menú", async () => {
        const { root, flush } = await setup();
        root.querySelector("button")?.click();
        await flush();
        panel()?.querySelector<HTMLAnchorElement>("a[href='/(modal:gasto-grupo/nuevo)']")?.click();
        await flush();
        await wait(20);
        expect(TestBed.inject(Router).url).toBe("/(modal:gasto-grupo/nuevo)");
        expect(root.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
    });

    it("sobre otra vista las cinco acciones se abren como modal y conservan la ruta y la query", async () => {
        const { root, flush } = await setup();
        await TestBed.inject(Router).navigateByUrl("/cuentas?x=1");
        await flush();
        root.querySelector("button")?.click();
        await flush();
        const hrefs = [...(panel()?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"));
        expect(hrefs).toEqual([
            "/cuentas(modal:movimiento/nuevo)?x=1",
            "/cuentas(modal:compras/nueva)?x=1",
            "/cuentas(modal:pago-recurrente/nuevo)?x=1",
            "/cuentas(modal:deuda-personal/nueva)?x=1",
            "/cuentas(modal:gasto-grupo/nuevo)?x=1",
        ]);
    });

    it("activar «Movimiento» abre el modal sobre la vista actual y cierra el menú", async () => {
        const { root, flush } = await setup();
        const router = TestBed.inject(Router);
        await router.navigateByUrl("/cuentas");
        await flush();
        root.querySelector("button")?.click();
        await flush();
        panel()?.querySelector<HTMLAnchorElement>("a[href*='movimiento/nuevo']")?.click();
        await flush();
        await wait(20);
        expect(router.url).toBe("/cuentas(modal:movimiento/nuevo)");
        expect(root.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
    });

    it("activar «Pago recurrente» abre el modal sobre la vista actual y cierra el menú", async () => {
        const { root, flush } = await setup();
        const router = TestBed.inject(Router);
        await router.navigateByUrl("/cuentas");
        await flush();
        root.querySelector("button")?.click();
        await flush();
        panel()?.querySelector<HTMLAnchorElement>("a[href*='pago-recurrente/nuevo']")?.click();
        await flush();
        await wait(20);
        expect(router.url).toBe("/cuentas(modal:pago-recurrente/nuevo)");
        expect(root.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
    });

    it("activar «Deuda personal» abre el modal sobre la vista actual, con su query, y cierra el menú", async () => {
        const { root, flush } = await setup();
        const router = TestBed.inject(Router);
        await router.navigateByUrl("/cuentas?x=1");
        await flush();
        root.querySelector("button")?.click();
        await flush();
        const link = panel()?.querySelector<HTMLAnchorElement>("a[href*='deuda-personal/nueva']");
        expect(link?.textContent.replace("receipt_long", "").trim()).toBe("Deuda personal");
        expect(link?.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("receipt_long");
        link?.click();
        await flush();
        await wait(20);
        expect(router.url).toBe("/cuentas(modal:deuda-personal/nueva)?x=1");
        expect(root.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
    });

    it("un lector no ve el botón (no puede registrar)", async () => {
        const { root } = await setup("READER");
        expect(root.querySelector("button")).toBeNull();
    });
});
