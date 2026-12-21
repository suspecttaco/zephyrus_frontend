import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { RingGaugeComponent, type RingSegment } from "./ring-gauge.component";

@Component({
    imports: [RingGaugeComponent],
    template: `
        <zx-ring-gauge label="Uso: 25 %" [segments]="segments()" [total]="total()" [size]="72">
            <b>25 %</b>
        </zx-ring-gauge>
    `,
})
class HostComponent {
    readonly segments = signal<RingSegment[]>([{ tone: "primary", value: 25 }]);
    readonly total = signal<number | undefined>(100);
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, segments: () => [...el.querySelectorAll("[data-testid='ring-segment']")] };
}

describe("RingGaugeComponent", () => {
    it("es una imagen con su etiqueta, el tamaño pedido y el contenido central", () => {
        const v = setup();
        const host = query(v.el, "zx-ring-gauge");
        expect(host.getAttribute("role")).toBe("img");
        expect(host.getAttribute("aria-label")).toBe("Uso: 25 %");
        expect(host.style.width).toBe("72px");
        expect(host.textContent).toContain("25 %");
    });

    it("un solo tramo sobre un total fijo dibuja el porcentaje exacto", () => {
        const v = setup();
        expect(v.segments()).toHaveLength(1);
        expect(v.segments()[0].getAttribute("stroke-dasharray")).toBe("25 75");
    });

    it("el trazo es de puntas redondas y mide 3,5 sobre 36 como el anillo del mockup", () => {
        const v = setup();
        const [segment] = v.segments();
        expect(segment.getAttribute("stroke-linecap")).toBe("round");
        expect(Number(segment.getAttribute("stroke-width")) / 100).toBeCloseTo(3.5 / 36, 2);
        expect(Number(segment.getAttribute("r")) / 100).toBeCloseTo(15 / 36, 2);
    });

    it("varios tramos se reparten el anillo sin superponerse", () => {
        const v = setup();
        v.fixture.componentInstance.total.set(undefined);
        v.fixture.componentInstance.segments.set([
            { tone: "success", value: 300 },
            { tone: "error", value: 100 },
        ]);
        v.fixture.detectChanges();
        const [first, second] = v.segments();
        expect(first.getAttribute("stroke-dasharray")).toBe("73.8 26.2");
        expect(second.getAttribute("stroke-dashoffset")).toBe("-75");
        expect(second.getAttribute("stroke-dasharray")).toBe("23.8 76.2");
    });

    it("sin valores no dibuja tramos y un exceso se recorta a una vuelta", () => {
        const v = setup();
        v.fixture.componentInstance.segments.set([{ tone: "primary", value: 0 }]);
        v.fixture.detectChanges();
        expect(v.segments()).toHaveLength(0);
        v.fixture.componentInstance.segments.set([{ tone: "error", value: 180 }]);
        v.fixture.detectChanges();
        expect(v.segments()[0].getAttribute("stroke-dasharray")).toBe("100 0");
    });
});
