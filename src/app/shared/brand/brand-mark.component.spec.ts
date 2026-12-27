import { TestBed } from "@angular/core/testing";
import { BrandMarkComponent } from "./brand-mark.component";

function render(size: number, inverted?: boolean) {
    const fixture = TestBed.createComponent(BrandMarkComponent);
    fixture.componentRef.setInput("size", size);
    if (inverted !== undefined) {
        fixture.componentRef.setInput("inverted", inverted);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("BrandMarkComponent", () => {
    it("dibuja el isotipo del manual al tamaño pedido y oculto a lectores de pantalla", () => {
        const host = render(30);
        const svg = host.querySelector("svg");
        expect(svg?.getAttribute("viewBox")).toBe("0 0 64 64");
        expect(svg?.getAttribute("width")).toBe("30");
        expect(svg?.getAttribute("height")).toBe("30");
        expect(svg?.getAttribute("aria-hidden")).toBe("true");
        expect([...host.querySelectorAll("path")].map((path) => path.getAttribute("d"))).toEqual([
            "M10 12H48L16 44H10V12Z",
            "M54 52H16L48 20H54V52Z",
        ]);
        expect(host.classList.contains("inverted")).toBe(false);
    });

    it("marca la versión invertida cuando se pide", () => {
        expect(render(28, true).classList.contains("inverted")).toBe(true);
    });
});
