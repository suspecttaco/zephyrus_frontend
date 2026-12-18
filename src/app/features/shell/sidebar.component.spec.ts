import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { availableNavItems, listItems, NAV_ITEMS } from "./nav-items";
import { SidebarComponent } from "./sidebar.component";
import { query } from "@app/testing/dom";

@Component({ template: "" })
class BlankComponent {}

@Component({
    imports: [SidebarComponent],
    template: `<zx-sidebar [items]="items" />`,
})
class HostComponent {
    readonly items = listItems(availableNavItems(NAV_ITEMS, ["", "perfil"]));
}

describe("SidebarComponent", () => {
    function setup() {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([{ path: "", component: BlankComponent }]),
                {
                    provide: AuthService,
                    useValue: {
                        user: signal({ name: "Ana", role: "MEMBER" }),
                        role: signal("MEMBER"),
                    },
                },
            ],
        });
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    it("tiene marca, navegación principal con solo Inicio y bloque de usuario como menú", () => {
        const root = setup();
        expect(root.querySelector("zx-sidebar")?.textContent).toContain("Zephyrus");
        const nav = root.querySelector("nav");
        expect(nav?.getAttribute("aria-label")).toBe("Navegación principal");
        expect([...(nav?.querySelectorAll("a") ?? [])].map((a) => a.textContent.replace(/\s+/g, " ").trim())).toEqual([
            "dashboardInicio",
        ]);
        expect(root.querySelector("zx-user-block button")?.getAttribute("aria-haspopup")).toBe("dialog");
        expect(root.querySelector("a[href='/perfil']")).toBeNull();
    });

    it("la barra lateral pegada arriba descuenta el aviso de conexión de su posición y su alto", () => {
        const root = setup();
        const sidebar = query(root, "zx-sidebar");
        expect(sidebar.classList.contains("zx-below-banner-top")).toBe(true);
        expect(sidebar.classList.contains("zx-below-banner-height")).toBe(true);
    });

    it("mide 240 px, se oculta en móvil y solo la lista se desplaza", () => {
        const root = setup();
        const sidebar = query(root, "zx-sidebar");
        for (const name of ["w-60", "hidden", "lg:flex", "sticky", "h-dvh", "flex-col"]) {
            expect(sidebar.classList.contains(name)).toBe(true);
        }
        expect(root.querySelector("nav")?.classList.contains("overflow-y-auto")).toBe(true);
        expect(sidebar.classList.contains("overflow-y-auto")).toBe(false);
    });
});
