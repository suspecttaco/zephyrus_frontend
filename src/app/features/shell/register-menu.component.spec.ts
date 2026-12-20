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
                { path: "movimientos/nuevo", children: [] },
                { path: "tarjetas/nueva", children: [] },
                { path: "pagos-recurrentes/nuevo", children: [] },
                { path: "gastos-grupo/nuevo", children: [] },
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

    it("«Registrar» es un botón primario de 44 px que abre un menú de cuatro acciones y enfoca la primera", async () => {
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
            "/movimientos/nuevo?origen=inicio",
            "/tarjetas/nueva",
            "/pagos-recurrentes/nuevo",
            "/gastos-grupo/nuevo",
        ]);
        expect(document.activeElement?.getAttribute("href")).toBe("/movimientos/nuevo?origen=inicio");
    });

    it("activar una acción navega y cierra el menú", async () => {
        const { root, flush } = await setup();
        root.querySelector("button")?.click();
        await flush();
        panel()?.querySelector<HTMLAnchorElement>("a[href='/pagos-recurrentes/nuevo']")?.click();
        await flush();
        await wait(20);
        expect(TestBed.inject(Router).url).toBe("/pagos-recurrentes/nuevo");
        expect(root.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
    });

    it("fuera de Inicio el movimiento no lleva origen", async () => {
        const { root, flush } = await setup();
        await TestBed.inject(Router).navigateByUrl("/cuentas");
        await flush();
        root.querySelector("button")?.click();
        await flush();
        expect(panel()?.querySelector("a")?.getAttribute("href")).toBe("/movimientos/nuevo");
    });

    it("un lector no ve el botón (no puede registrar)", async () => {
        const { root } = await setup("READER");
        expect(root.querySelector("button")).toBeNull();
    });
});
