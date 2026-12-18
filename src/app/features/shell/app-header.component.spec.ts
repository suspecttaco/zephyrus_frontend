import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { AppHeaderComponent } from "./app-header.component";
import { UnreadCountService } from "@app/core/notifications";
import { query } from "@app/testing/dom";

@Component({
    imports: [AppHeaderComponent],
    template: `
        <zx-app-header (menuRequested)="opened.set(opened() + 1)">
            @if (withSlot()) {
                <div zxHouseholdSlot id="selector" class="w-48">Hogar</div>
            }
        </zx-app-header>
    `,
})
class HostComponent {
    readonly opened = signal(0);
    readonly withSlot = signal(false);
}

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            {
                provide: UnreadCountService,
                useValue: { count: signal(null), status: signal("idle"), error: signal(null), refresh: vi.fn() },
            },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return { fixture, host: fixture.componentInstance, root: fixture.nativeElement as HTMLElement };
}

describe("AppHeaderComponent", () => {
    it("el contenedor reservado del selector de hogar está vacío, es flexible y sin controles falsos", () => {
        const { root } = setup();
        const slot = query(root, "[data-testid='household-slot']");
        expect(slot.textContent.trim()).toBe("");
        expect(slot.children.length).toBe(0);
        expect(slot.classList.contains("flex-1")).toBe(true);
        expect(slot.classList.contains("min-w-0")).toBe(true);
        expect(slot.classList.contains("border")).toBe(false);
    });

    it("al proyectar un control, la campana sigue después del contenedor y no se encogen", () => {
        const { fixture, host, root } = setup();
        host.withSlot.set(true);
        fixture.detectChanges();
        const slot = query(root, "[data-testid='household-slot']");
        expect(slot.querySelector("#selector")).not.toBeNull();
        const children = [...(root.querySelector("header")?.children ?? [])];
        const slotIndex = children.indexOf(slot);
        const bell = children.findIndex((child) => child.tagName === "ZX-NOTIFICATION-BELL");
        expect(bell).toBeGreaterThan(slotIndex);
        expect(children[bell]?.classList.contains("shrink-0")).toBe(true);
    });

    it("el botón de menú (solo móvil) tiene el nombre «Abrir menú de navegación», 44 px y emite menuRequested", () => {
        const { fixture, host, root } = setup();
        const button = query(root, "button[aria-label='Abrir menú de navegación']");
        expect(button.classList.contains("lg:hidden")).toBe(true);
        expect(button.classList.contains("h-11")).toBe(true);
        button.click();
        fixture.detectChanges();
        expect(host.opened()).toBe(1);
    });

    it("en móvil flota sin fondo ni barra (fixed, sin pointer-events salvo los botones); en escritorio es una barra", () => {
        const { root } = setup();
        const header = query(root, "header");
        for (const name of ["fixed", "top-0", "pointer-events-none", "lg:static", "lg:bg-surface", "lg:border-b"]) {
            expect(header.classList.contains(name), name).toBe(true);
        }
        expect(header.classList.contains("bg-surface")).toBe(false);
        expect(header.className).toContain("env(safe-area-inset-top)");
        expect(header.className).toContain("env(safe-area-inset-left)");
        expect(header.className).toContain("env(safe-area-inset-right)");
    });

    it("la cabecera fija se corre bajo el aviso de conexión sin perder top-0", () => {
        const { root } = setup();
        const header = query(root, "header");
        expect(header.classList.contains("zx-below-banner-top")).toBe(true);
        expect(header.classList.contains("top-0")).toBe(true);
    });

    it("los dos botones flotantes son circulares, de 44 px y con borde; no hay marca, avatar ni enlace a /perfil", () => {
        const { root } = setup();
        const menu = query(root, "button[aria-label='Abrir menú de navegación']");
        const bell = query(root, "zx-notification-bell button");
        for (const button of [menu, bell]) {
            expect(button.classList.contains("h-11")).toBe(true);
            expect(button.classList.contains("w-11")).toBe(true);
            expect(button.classList.contains("border")).toBe(true);
            expect(button.classList.contains("bg-surface")).toBe(true);
        }
        expect(menu.classList.contains("max-lg:rounded-full")).toBe(true);
        expect(query(root, "zx-notification-bell").className).toContain("max-lg:[&>button]:rounded-full");
        expect(menu.getAttribute("aria-haspopup")).toBe("dialog");
        expect(root.textContent).not.toContain("Zephyrus");
        expect(root.querySelector("zx-avatar, a[href='/perfil'], zx-user-menu, zx-user-block")).toBeNull();
    });
});
