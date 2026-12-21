import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { MovementsPagerComponent } from "./movements-pager.component";

function render(page: number, totalPages: number, busy = false) {
    const fixture = TestBed.createComponent(MovementsPagerComponent);
    fixture.componentRef.setInput("page", page);
    fixture.componentRef.setInput("totalPages", totalPages);
    fixture.componentRef.setInput("busy", busy);
    const emitted: number[] = [];
    fixture.componentInstance.pageChange.subscribe((value) => emitted.push(value));
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, emitted };
}

const pages = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>("[data-testid='pager-page']")];

describe("MovementsPagerComponent", () => {
    it("es una navegación con nombre, anterior y siguiente con texto y la página actual marcada", () => {
        const { el } = render(2, 5);
        expect(query(el, "nav").getAttribute("aria-label")).toBe("Paginación de movimientos");
        expect(query(el, "[data-testid='pager-prev']").textContent).toContain("Anterior");
        expect(query(el, "[data-testid='pager-next']").textContent).toContain("Siguiente");
        expect(pages(el).map((button) => button.getAttribute("aria-current"))).toEqual([
            null,
            "page",
            null,
            null,
            null,
        ]);
        expect(pages(el)[1].getAttribute("aria-label")).toBe("Página 2");
    });

    it("la página actual usa el chip activo y las demás el borde, igual que los filtros", () => {
        const { el } = render(1, 3);
        expect(pages(el)[0].classList.contains("bg-primary")).toBe(true);
        expect(pages(el)[1].classList.contains("border-outline-variant")).toBe(true);
    });

    it("en móvil el estado «Página 2 de 5» sustituye a los números y los botones miden 44 px (40 desde 768)", () => {
        const { el } = render(2, 5);
        const status = query(el, "[data-testid='pager-status']");
        expect(status.textContent.trim()).toBe("Página 2 de 5");
        expect(status.classList.contains("md:hidden")).toBe(true);
        expect(query(el, "ol").classList.contains("hidden")).toBe(true);
        for (const button of [query(el, "[data-testid='pager-prev']"), pages(el)[0]]) {
            expect(button.classList.contains("min-h-11")).toBe(true);
            expect(button.classList.contains("md:min-h-10")).toBe(true);
        }
    });

    it("emite la página elegida; la actual no emite", () => {
        const { el, emitted } = render(3, 5);
        (query(el, "[data-testid='pager-prev']") as HTMLButtonElement).click();
        (query(el, "[data-testid='pager-next']") as HTMLButtonElement).click();
        pages(el)[4].click();
        pages(el)[2].click();
        expect(emitted).toEqual([2, 4, 5]);
    });

    it("en los extremos deshabilita el botón correspondiente", () => {
        const first = render(1, 3).el;
        expect((query(first, "[data-testid='pager-prev']") as HTMLButtonElement).disabled).toBe(true);
        expect((query(first, "[data-testid='pager-next']") as HTMLButtonElement).disabled).toBe(false);
        const last = render(3, 3).el;
        expect((query(last, "[data-testid='pager-next']") as HTMLButtonElement).disabled).toBe(true);
    });

    it("ocupado deshabilita todo", () => {
        const { el } = render(2, 5, true);
        expect((query(el, "[data-testid='pager-prev']") as HTMLButtonElement).disabled).toBe(true);
        expect((query(el, "[data-testid='pager-next']") as HTMLButtonElement).disabled).toBe(true);
        expect(pages(el).every((button) => button.disabled)).toBe(true);
    });

    it("con muchas páginas dibuja elipsis ocultas a los lectores", () => {
        const { el } = render(10, 20);
        const gaps = [...el.querySelectorAll("ol li span[aria-hidden='true']")];
        expect(gaps.map((gap) => gap.textContent.trim())).toEqual(["…", "…"]);
    });
});
