import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { DisclosureComponent } from "./disclosure.component";

@Component({
    imports: [DisclosureComponent],
    template: `<zx-disclosure label="Ver desglose"><p>Contenido</p></zx-disclosure>`,
})
class HostComponent {}

describe("DisclosureComponent", () => {
    it("nace cerrado, con el rótulo en un summary alcanzable y el contenido animado", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const details = query(el, "details") as HTMLDetailsElement;
        expect(details.open).toBe(false);
        expect(query(el, "summary").textContent).toContain("Ver desglose");
        expect(query(el, "summary").className).toContain("min-h-11");
        expect(query(el, "details > div").classList.contains("zx-details-body")).toBe(true);
        expect(query(el, "zx-disclosure").classList.contains("basis-full")).toBe(false);
    });

    it("al abrir ocupa toda la fila de su contenedor y al cerrar vuelve a su ancho", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const details = query(el, "details") as HTMLDetailsElement;
        details.open = true;
        details.dispatchEvent(new Event("toggle"));
        fixture.detectChanges();
        expect(query(el, "zx-disclosure").classList.contains("basis-full")).toBe(true);
        details.open = false;
        details.dispatchEvent(new Event("toggle"));
        fixture.detectChanges();
        expect(query(el, "zx-disclosure").classList.contains("basis-full")).toBe(false);
    });
});
