import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { NavListComponent } from "./nav-list.component";
import { ADMIN_NAV_ITEM, NAV_ITEMS, type NavItem } from "./nav-items";

@Component({ template: "" })
class BlankComponent {}

@Component({
    imports: [NavListComponent],
    template: `<zx-nav-list [items]="items()" (activated)="activations.set(activations() + 1)" />`,
})
class HostComponent {
    readonly items = signal<readonly NavItem[]>(
        NAV_ITEMS.filter((item) => ["home", "accounts", "cards"].includes(item.id)),
    );
    readonly activations = signal(0);
}

async function setup(url = "/") {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "", pathMatch: "full", component: BlankComponent },
                { path: "cuentas", component: BlankComponent },
                { path: "cuentas/:id", component: BlankComponent },
                { path: "tarjetas", component: BlankComponent },
                { path: "movimientos", component: BlankComponent },
                { path: "movimientos/nuevo", component: BlankComponent },
                { path: "liquidaciones", component: BlankComponent },
                { path: "liquidaciones/nueva", component: BlankComponent },
                { path: "liquidaciones/:id", component: BlankComponent },
                { path: "deudas", component: BlankComponent },
                { path: "deudas/nueva", component: BlankComponent },
                { path: "deudas/:id", component: BlankComponent },
                { path: "prestamos", component: BlankComponent },
                { path: "prestamos/:id", component: BlankComponent },
                { path: "inversiones", component: BlankComponent },
                { path: "inversiones/:id", component: BlankComponent },
                { path: "presupuestos", component: BlankComponent },
                { path: "presupuestos/nuevo", component: BlankComponent },
                { path: "reportes", component: BlankComponent },
                { path: "categorias", component: BlankComponent },
                { path: "administracion/usuarios", component: BlankComponent },
                { path: "administracion/auditoria", component: BlankComponent },
            ]),
        ],
    });
    const harness = await RouterTestingHarness.create();
    const fixture = TestBed.createComponent(HostComponent);
    await harness.navigateByUrl(url);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, harness, host: fixture.componentInstance, root: fixture.nativeElement as HTMLElement };
}

const links = (root: HTMLElement) => [...root.querySelectorAll("a")];

describe("NavListComponent", () => {
    it("pinta un enlace por ítem con icono aria-hidden, texto, 44 px y destino absoluto", async () => {
        const { root } = await setup();
        const anchors = links(root);
        expect(anchors.map((a) => a.textContent.replace(/\s+/g, " ").trim())).toEqual([
            "dashboardInicio",
            "receipt_longCuentas",
            "credit_cardTarjetas y plazos",
        ]);
        expect(anchors.map((a) => a.getAttribute("href"))).toEqual(["/", "/cuentas", "/tarjetas"]);
        for (const a of anchors) {
            expect(a.classList.contains("min-h-11")).toBe(true);
            expect(a.querySelector(".material-symbols-outlined")?.getAttribute("aria-hidden")).toBe("true");
        }
    });

    it("Inicio es activo solo con la ruta exacta", async () => {
        const { root } = await setup("/");
        expect(links(root).map((a) => a.getAttribute("aria-current"))).toEqual(["page", null, null]);
        const active = links(root)[0];
        expect(active.classList.contains("bg-surface-container-low")).toBe(true);
        expect(active.classList.contains("text-primary")).toBe(true);
    });

    it("los demás ítems se activan por prefijo y Inicio deja de serlo", async () => {
        const { root } = await setup("/cuentas/abc");
        expect(links(root).map((a) => a.getAttribute("aria-current"))).toEqual([null, "page", null]);
        expect(links(root)[0].classList.contains("text-primary")).toBe(false);
        expect(links(root)[1].classList.contains("text-primary")).toBe(true);
    });

    it("cambia el color con la transición de estado de 100 ms y emite activated al pulsar", async () => {
        const { fixture, host, root } = await setup();
        const anchor = links(root)[2];
        expect(anchor.classList.contains("transition-colors")).toBe(true);
        expect(anchor.classList.contains("duration-state-change")).toBe(true);
        anchor.click();
        fixture.detectChanges();
        expect(host.activations()).toBe(1);
    });

    it.each(["/liquidaciones", "/liquidaciones?vista=cerradas", "/liquidaciones/nueva?de=a&a=b", "/liquidaciones/abc"])(
        "«Liquidaciones» queda con aria-current en %s",
        async (url) => {
            const view = await setup(url);
            view.host.items.set(NAV_ITEMS.filter((item) => ["home", "settlements"].includes(item.id)));
            view.fixture.detectChanges();
            await view.fixture.whenStable();
            view.fixture.detectChanges();
            expect(links(view.root).map((a) => a.getAttribute("aria-current"))).toEqual([null, "page"]);
        },
    );

    it.each(["/deudas", "/deudas?estado=disputa&pagina=2", "/deudas/nueva?gasto=a", "/deudas/abc"])(
        "«Deudas del hogar» queda con aria-current en %s",
        async (url) => {
            const view = await setup(url);
            view.host.items.set(NAV_ITEMS.filter((item) => ["home", "debts"].includes(item.id)));
            view.fixture.detectChanges();
            await view.fixture.whenStable();
            view.fixture.detectChanges();
            expect(links(view.root).map((a) => a.getAttribute("aria-current"))).toEqual([null, "page"]);
        },
    );

    describe("destinos exactos", () => {
        async function withMovements(url: string) {
            const view = await setup(url);
            view.host.items.set(NAV_ITEMS.filter((item) => ["home", "movements"].includes(item.id)));
            view.fixture.detectChanges();
            await view.fixture.whenStable();
            view.fixture.detectChanges();
            return view;
        }

        it("«Movimientos» se activa con sus filtros en la URL y no en /movimientos/nuevo", async () => {
            const withFilters = await withMovements("/movimientos?tipo=EGRESO&pagina=2");
            expect(links(withFilters.root).map((a) => a.getAttribute("aria-current"))).toEqual([null, "page"]);
        });

        it("/movimientos/nuevo no marca «Movimientos» ni «Inicio»", async () => {
            const view = await withMovements("/movimientos/nuevo");
            expect(links(view.root).map((a) => a.getAttribute("aria-current"))).toEqual([null, null]);
        });

        it("Inicio sigue activo con ?dias=7", async () => {
            const view = await withMovements("/?dias=7");
            expect(links(view.root).map((a) => a.getAttribute("aria-current"))).toEqual(["page", null]);
        });
    });

    describe("destinos hermanos (also)", () => {
        async function withLoans(url: string) {
            const view = await setup(url);
            view.host.items.set(NAV_ITEMS.filter((item) => ["home", "loans"].includes(item.id)));
            view.fixture.detectChanges();
            await view.fixture.whenStable();
            view.fixture.detectChanges();
            return view;
        }

        it.each(["/prestamos", "/prestamos/abc?x=1", "/inversiones", "/inversiones/abc?vista=rendimientos"])(
            "«Préstamos e inversiones» queda con aria-current en %s",
            async (url) => {
                const view = await withLoans(url);
                expect(links(view.root).map((a) => a.getAttribute("aria-current"))).toEqual([null, "page"]);
            },
        );

        it("al navegar de /prestamos a /inversiones sigue activo y al volver a / se apaga", async () => {
            const view = await withLoans("/prestamos");
            await view.harness.navigateByUrl("/inversiones");
            view.fixture.detectChanges();
            expect(links(view.root).map((a) => a.getAttribute("aria-current"))).toEqual([null, "page"]);
            await view.harness.navigateByUrl("/");
            view.fixture.detectChanges();
            expect(links(view.root).map((a) => a.getAttribute("aria-current"))).toEqual(["page", null]);
        });

        it.each([
            "/presupuestos",
            "/presupuestos/nuevo",
            "/presupuestos?mes=todos",
            "/reportes?vista=balance",
            "/categorias?q=ali",
        ])("«Presupuestos y reportes» queda con aria-current en %s y «Préstamos» no", async (url) => {
            const view = await setup(url);
            view.host.items.set(NAV_ITEMS.filter((item) => ["loans", "reports"].includes(item.id)));
            view.fixture.detectChanges();
            await view.fixture.whenStable();
            view.fixture.detectChanges();
            expect(links(view.root).map((a) => a.getAttribute("aria-current"))).toEqual([null, "page"]);
        });
    });

    describe("administración", () => {
        it.each(["/administracion/usuarios", "/administracion/auditoria?resultado=denied"])(
            "«Administración» queda con aria-current en %s",
            async (url) => {
                const view = await setup(url);
                view.host.items.set([NAV_ITEMS[0], ADMIN_NAV_ITEM]);
                view.fixture.detectChanges();
                await view.fixture.whenStable();
                view.fixture.detectChanges();
                expect(links(view.root).map((a) => a.getAttribute("aria-current"))).toEqual([null, "page"]);
            },
        );
    });
});
