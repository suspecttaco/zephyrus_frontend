import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { ProgressBarComponent, type ProgressVariant } from "./progress-bar.component";

@Component({
    imports: [ProgressBarComponent],
    template: `<zx-progress-bar label="Uso del límite" [value]="value()" [variant]="variant()" />`,
})
class HostComponent {
    readonly value = signal(31);
    readonly variant = signal<ProgressVariant>("normal");
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        host: fixture.componentInstance,
        bar: () => query(el, "zx-progress-bar"),
        fill: () => query(el, "zx-progress-bar > div"),
    };
}

describe("ProgressBarComponent", () => {
    it("el relleno entra creciendo desde cero y anima su ancho al cambiar", () => {
        const { fill } = setup();
        expect(fill().classList.contains("zx-bar-fill")).toBe(true);
        expect(fill().classList.contains("transition-[width]")).toBe(true);
    });

    it("expone rol progressbar con valores y nombre accesible", () => {
        const { bar, fill } = setup();
        expect(bar().getAttribute("role")).toBe("progressbar");
        expect(bar().getAttribute("aria-valuenow")).toBe("31");
        expect(bar().getAttribute("aria-valuemin")).toBe("0");
        expect(bar().getAttribute("aria-valuemax")).toBe("100");
        expect(bar().getAttribute("aria-label")).toBe("Uso del límite");
        expect(fill().style.width).toBe("31%");
    });

    it.each([
        [-5, "0"],
        [140, "100"],
        [Number.NaN, "0"],
        [Number.POSITIVE_INFINITY, "100"],
    ])("acota %j a %j", (value, expected) => {
        const { fixture, host, bar, fill } = setup();
        host.value.set(value);
        fixture.detectChanges();
        expect(bar().getAttribute("aria-valuenow")).toBe(expected);
        expect(fill().style.width).toBe(`${expected}%`);
    });

    it("cada variante usa su color de relleno", () => {
        const { fixture, host, fill } = setup();
        expect(fill().classList.contains("bg-primary")).toBe(true);
        host.variant.set("installments");
        fixture.detectChanges();
        expect(fill().classList.contains("bg-success")).toBe(true);
        expect(fill().classList.contains("bg-primary")).toBe(false);
    });

    it("la transición de ancho se anula con movimiento reducido", () => {
        expect(setup().fill().className).toContain("motion-reduce:transition-none");
    });
});
