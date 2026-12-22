import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { RecurringSkeletonComponent } from "./recurring-skeleton.component";

@Component({
    imports: [RecurringSkeletonComponent],
    template: `<zx-recurring-skeleton [kind]="kind()" />`,
})
class HostComponent {
    readonly kind = signal<"list" | "calendar" | "detail" | "page">("list");
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    return { fixture, host: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("RecurringSkeletonComponent", () => {
    it("anuncia la carga con role status y aria-busy", () => {
        const v = setup();
        const skeleton = query(v.el, "zx-recurring-skeleton");
        expect(skeleton.getAttribute("role")).toBe("status");
        expect(skeleton.getAttribute("aria-busy")).toBe("true");
        expect(skeleton.textContent).toContain("Cargando…");
    });

    it("la lista repite tres tarjetas con el alto de la calca por ancho", () => {
        const v = setup();
        const cards = v.el.querySelectorAll("zx-recurring-skeleton > div.border");
        expect(cards).toHaveLength(3);
        expect((cards[0] as HTMLElement).style.height).toBe("243px");
        expect(cards[0].querySelectorAll(".zx-skeleton-block").length).toBeGreaterThan(4);
    });

    it("el calendario repite tres grupos por día y el detalle filas de ocurrencia", () => {
        const v = setup();
        v.host.kind.set("calendar");
        v.fixture.detectChanges();
        expect(v.el.querySelectorAll("zx-recurring-skeleton > div.flex-col")).toHaveLength(3);
        v.host.kind.set("detail");
        v.fixture.detectChanges();
        expect(v.el.querySelectorAll("zx-recurring-skeleton > div.border")).toHaveLength(3);
    });

    it("la ficha completa trae migas de escritorio y los dos bloques móviles", () => {
        const v = setup();
        v.host.kind.set("page");
        v.fixture.detectChanges();
        expect(v.el.querySelector(".max-md\\:hidden")).not.toBeNull();
        expect(v.el.querySelectorAll(".md\\:hidden")).toHaveLength(2);
    });
});
