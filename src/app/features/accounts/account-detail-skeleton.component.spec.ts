import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { AccountDetailSkeletonComponent } from "./account-detail-skeleton.component";

describe("AccountDetailSkeletonComponent", () => {
    function render() {
        const fixture = TestBed.createComponent(AccountDetailSkeletonComponent);
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    it("es un estado de carga anunciado: role=status, aria-busy y el texto «Cargando…» solo para lectores", () => {
        const el = render();
        expect(el.getAttribute("role")).toBe("status");
        expect(el.getAttribute("aria-busy")).toBe("true");
        expect(query(el, ".sr-only").textContent.trim()).toBe("Cargando…");
    });

    it("no contiene ningún encabezado (el h1 llega con los datos)", () => {
        const el = render();
        expect(el.querySelector("h1, h2, h3")).toBeNull();
    });

    it("las barras pulsan con zx-skeleton-block y el contenido visual queda oculto a los lectores", () => {
        const el = render();
        expect(el.querySelectorAll(".zx-skeleton-block").length).toBeGreaterThan(10);
        for (const section of el.querySelectorAll("section")) {
            expect(section.getAttribute("aria-hidden")).toBe("true");
        }
    });

    it("repite la tarjeta de resumen y la sección de movimientos con cuatro filas", () => {
        const el = render();
        expect(el.querySelectorAll("section")).toHaveLength(2);
        expect(query(el, "zx-movement-rows-skeleton").children).toHaveLength(4);
    });

    it("las filas de 44 px en móvil se reducen a 16 desde 768 px", () => {
        const el = render();
        const action = query(el, "zx-movement-rows-skeleton .h-11");
        expect(action.classList.contains("md:h-4")).toBe(true);
    });

    it("la tarjeta de resumen dibuja un solo bloque de saldo y ninguno de «Te deben»", () => {
        const el = render();
        const summary = query(el, "section");
        expect(summary.querySelectorAll(".bg-surface-container.rounded-md")).toHaveLength(1);
        expect(summary.querySelector(".bg-surface-container-low")).toBeNull();
        expect(summary.querySelector(".md\\:grid-cols-2")).toBeNull();
    });

    it("la sección de movimientos cierra con la zona del paginador: anterior, páginas y siguiente", () => {
        const el = render();
        const footer = el.querySelectorAll("section")[1].lastElementChild as HTMLElement;
        expect(footer.classList.contains("border-t")).toBe(true);
        expect(footer.querySelectorAll(".zx-skeleton-block").length).toBeGreaterThanOrEqual(6);
        expect(footer.querySelector(".md\\:justify-between")).toBeNull();
        expect(footer.classList.contains("md:justify-between")).toBe(true);
    });
});
