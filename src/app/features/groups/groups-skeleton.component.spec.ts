import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { GroupsSkeletonComponent } from "./groups-skeleton.component";

function setup(kind: "list" | "detail" | "members", count?: number) {
    const fixture = TestBed.createComponent(GroupsSkeletonComponent);
    fixture.componentRef.setInput("kind", kind);
    if (count !== undefined) {
        fixture.componentRef.setInput("count", count);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("GroupsSkeletonComponent", () => {
    it("anuncia la carga como estado ocupado con el texto de carga", () => {
        const el = setup("list");
        expect(el.getAttribute("role")).toBe("status");
        expect(el.getAttribute("aria-busy")).toBe("true");
        expect(query(el, ".sr-only").textContent.trim()).toBe("Cargando…");
    });

    it("la lista repite la cuadrícula 1, 2 y 3 columnas con tres tarjetas de pie con borde", () => {
        const el = setup("list");
        const grid = query(el, "div.grid");
        for (const name of ["grid-cols-1", "md:grid-cols-2", "lg:grid-cols-3", "gap-gutter-md"]) {
            expect(grid.classList.contains(name), name).toBe(true);
        }
        expect(grid.children).toHaveLength(3);
        for (const card of grid.children) {
            expect(card.classList.contains("rounded-lg")).toBe(true);
            expect(card.classList.contains("p-gutter-md")).toBe(true);
            expect(card.classList.contains("md:p-gutter-lg")).toBe(true);
            expect(card.querySelector("div.border-t.pt-gutter-md")).not.toBeNull();
        }
        expect(el.querySelectorAll(".zx-skeleton-block").length).toBeGreaterThan(9);
    });

    it("el número de tarjetas es configurable", () => {
        expect(query(setup("list", 5), "div.grid").children).toHaveLength(5);
    });

    it("el detalle trae la tarjeta de cabecera con su fila de metadatos, el título «Miembros» y tres filas", () => {
        const el = setup("detail");
        const header = query(el, "div.p-gutter-md");
        expect(header.classList.contains("md:p-gutter-xl")).toBe(true);
        expect(header.querySelector("div.border-t.pt-gutter-sm")).not.toBeNull();
        const rows = [...el.querySelectorAll("div.rounded-lg.md\\:p-gutter-lg")];
        expect(rows).toHaveLength(3);
    });

    it("solo los miembros: tres filas y nada de tarjeta de cabecera", () => {
        const el = setup("members");
        expect(el.querySelectorAll("div.rounded-lg")).toHaveLength(3);
        expect(el.querySelector("div.md\\:p-gutter-xl")).toBeNull();
    });
});
