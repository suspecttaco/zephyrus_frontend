import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query, spacedText } from "@app/testing/dom";
import { SplitBarComponent, type SplitBarVariant } from "./split-bar.component";
import { SplitLegendComponent } from "./split-legend.component";

@Component({
    imports: [SplitBarComponent, SplitLegendComponent],
    template: `
        <zx-split-bar
            label="Uso del límite: tu parte $150.00, te deben $50.00"
            [ownPercent]="own()"
            [owedPercent]="owed()"
            [reservedPercent]="reserved()"
            [variant]="variant()"
        />
        <zx-split-legend own="Tu parte $150.00" owed="Te deben $50.00" />
    `,
})
class HostComponent {
    readonly own = signal(30);
    readonly owed = signal(10);
    readonly reserved = signal(0);
    readonly variant = signal<SplitBarVariant>("normal");
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        host: fixture.componentInstance,
        bar: () => query(el, "zx-split-bar"),
        own: () => el.querySelector<HTMLElement>("[data-segment='own']"),
        owed: () => el.querySelector<HTMLElement>("[data-segment='owed']"),
        reserved: () => el.querySelector<HTMLElement>("[data-segment='reserved']"),
        legend: () => query(el, "zx-split-legend"),
    };
}

describe("SplitBarComponent", () => {
    it("es una imagen con la etiqueta completa de cifras", () => {
        const { bar } = setup();
        expect(bar().getAttribute("role")).toBe("img");
        expect(bar().getAttribute("aria-label")).toBe("Uso del límite: tu parte $150.00, te deben $50.00");
    });

    it("pinta los dos tramos con su ancho", () => {
        const { own, owed } = setup();
        expect(own()?.style.width).toBe("30%");
        expect(owed()?.style.width).toBe("10%");
    });

    it("el tramo propio y el por cobrar son sólidos (primario e info) y no llevan trama", () => {
        const { own, owed } = setup();
        expect(own()?.classList.contains("bg-primary")).toBe(true);
        expect(owed()?.classList.contains("bg-info")).toBe(true);
        expect(own()?.classList.contains("zx-reserved-stripes")).toBe(false);
        expect(owed()?.classList.contains("zx-reserved-stripes")).toBe(false);
    });

    it("el tramo reservado lleva la trama de rayas, va al final y se acota al espacio libre", () => {
        const { fixture, host, own, owed, reserved } = setup();
        expect(reserved()).toBeNull();
        host.reserved.set(25);
        fixture.detectChanges();
        expect(reserved()?.classList.contains("zx-reserved-stripes")).toBe(true);
        expect(reserved()?.style.width).toBe("25%");
        expect(reserved()?.previousElementSibling).toBe(owed());
        expect(owed()?.previousElementSibling).toBe(own());
        host.reserved.set(90);
        fixture.detectChanges();
        expect(reserved()?.style.width).toBe("60%");
    });

    it("un tramo en cero no se pinta", () => {
        const { fixture, host, own, owed } = setup();
        host.owed.set(0);
        fixture.detectChanges();
        expect(owed()).toBeNull();
        host.own.set(0);
        host.owed.set(20);
        fixture.detectChanges();
        expect(own()).toBeNull();
        expect(owed()?.style.width).toBe("20%");
    });

    it("acota valores fuera de rango sin pasarse del 100 %", () => {
        const { fixture, host, own, owed } = setup();
        host.own.set(90);
        host.owed.set(40);
        fixture.detectChanges();
        expect(own()?.style.width).toBe("90%");
        expect(owed()?.style.width).toBe("10%");
        host.own.set(Number.NaN);
        host.owed.set(-4);
        fixture.detectChanges();
        expect(own()).toBeNull();
        expect(owed()).toBeNull();
    });

    it("anima el ancho y respeta movimiento reducido", () => {
        const { own, owed } = setup();
        for (const segment of [own(), owed()]) {
            expect(segment?.classList.contains("zx-bar-fill")).toBe(true);
            expect(segment?.classList.contains("transition-[width]")).toBe(true);
            expect(segment?.classList.contains("motion-reduce:transition-none")).toBe(true);
        }
    });

    it("el color del tramo propio sigue la variante", () => {
        const { fixture, host, own } = setup();
        host.variant.set("exceeded");
        fixture.detectChanges();
        expect(own()?.classList.contains("bg-error")).toBe(true);
    });

    it("la leyenda trae los importes en texto", () => {
        const { legend } = setup();
        expect(spacedText(legend())).toBe("Tu parte $150.00 Te deben $50.00");
    });
});
