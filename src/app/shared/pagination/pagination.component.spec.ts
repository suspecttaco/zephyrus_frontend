import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { PaginationComponent } from "./pagination.component";

@Component({
    imports: [PaginationComponent],
    template: `<zx-pagination
        [page]="page()"
        [totalPages]="totalPages()"
        [busy]="busy()"
        (pageChange)="emitted.push($event)"
    />`,
})
class HostComponent {
    readonly page = signal(2);
    readonly totalPages = signal(3);
    readonly busy = signal(false);
    readonly emitted: number[] = [];
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const [previous, next] = [...el.querySelectorAll("button")] as [HTMLButtonElement, HTMLButtonElement];
    return { fixture, host: fixture.componentInstance, el, previous, next };
}

describe("PaginationComponent", () => {
    it("muestra «Página 2 de 3» en una región aria-live polite dentro de un nav con nombre", () => {
        const { el } = setup();
        const status = query(el, "[aria-live]");
        expect(status.textContent.trim()).toBe("Página 2 de 3");
        expect(status.getAttribute("aria-live")).toBe("polite");
        expect(query(el, "nav").getAttribute("aria-label")).toBe("Paginación");
    });

    it("«Anterior» y «Siguiente» emiten la página vecina y miden 44 px", () => {
        const { host, previous, next } = setup();
        next.click();
        previous.click();
        expect(host.emitted).toEqual([3, 1]);
        expect(previous.textContent).toContain("Anterior");
        expect(next.textContent).toContain("Siguiente");
        expect(previous.className).toContain("min-h-11");
    });

    it("en la primera página «Anterior» queda con aria-disabled y no emite", () => {
        const { fixture, host, previous, next } = setup();
        host.page.set(1);
        fixture.detectChanges();
        previous.click();
        expect(previous.getAttribute("aria-disabled")).toBe("true");
        expect(next.hasAttribute("aria-disabled")).toBe(false);
        expect(host.emitted).toEqual([]);
    });

    it("en la última página «Siguiente» queda con aria-disabled y no emite", () => {
        const { fixture, host, next } = setup();
        host.page.set(3);
        fixture.detectChanges();
        next.click();
        expect(next.getAttribute("aria-disabled")).toBe("true");
        expect(host.emitted).toEqual([]);
    });

    it("con busy ambos botones quedan con aria-disabled y no emiten", () => {
        const { fixture, host, previous, next } = setup();
        host.busy.set(true);
        fixture.detectChanges();
        previous.click();
        next.click();
        expect(previous.getAttribute("aria-disabled")).toBe("true");
        expect(next.getAttribute("aria-disabled")).toBe("true");
        expect(host.emitted).toEqual([]);
    });

    it("los botones animan color con el token de cambio de estado", () => {
        const { previous } = setup();
        expect(previous.className).toContain("transition-colors");
        expect(previous.className).toContain("duration-state-change");
    });
});
