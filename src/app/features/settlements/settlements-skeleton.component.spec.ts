import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { SettlementsSkeletonComponent } from "./settlements-skeleton.component";

type Kind = "page" | "opening" | "pairs" | "plan" | "rows" | "detail";

@Component({
    imports: [SettlementsSkeletonComponent],
    template: `<zx-settlements-skeleton [kind]="kind()" />`,
})
class HostComponent {
    readonly kind = signal<Kind>("page");
}

function render(kind: Kind) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.kind.set(kind);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("SettlementsSkeletonComponent", () => {
    it.each(["page", "opening", "pairs", "plan", "rows", "detail"] as const)(
        "%s se anuncia como ocupado y es decorativo por dentro",
        (kind) => {
            const host = query(render(kind), "zx-settlements-skeleton");
            expect(host.getAttribute("role")).toBe("status");
            expect(host.getAttribute("aria-busy")).toBe("true");
            expect(host.querySelector("[aria-hidden='true']")).not.toBeNull();
            expect(host.querySelector(".zx-skeleton-block")).not.toBeNull();
        },
    );

    it("page repite las dos columnas del mockup: saldos y plan a la izquierda, lista a la derecha", () => {
        const el = render("page");
        const grid = query(el, ".lg\\:grid-cols-2");
        expect(grid.children).toHaveLength(2);
        expect(grid.children[0].children).toHaveLength(2);
    });

    it("pairs dibuja tres filas con avatar de 32 px y botón de 36 px", () => {
        const el = render("pairs");
        expect(el.querySelectorAll(".h-8.w-8.rounded-full")).toHaveLength(3);
        expect(el.querySelectorAll(".h-9.w-28.rounded-full")).toHaveLength(3);
    });

    it("rows dibuja tres filas con avatar de 36 px", () => {
        expect(render("rows").querySelectorAll(".h-9.w-9.rounded-full")).toHaveLength(3);
    });

    it("detail dibuja la rejilla de cinco tarjetas del avance", () => {
        expect(render("detail").querySelectorAll(".sm\\:grid-cols-5 > div")).toHaveLength(5);
    });

    it("detail no dibuja bloques que la vista puede no tener: ni columnas ni filas de lista", () => {
        const el = render("detail");
        expect(el.querySelector(".lg\\:grid-cols-2")).toBeNull();
        expect(el.querySelector(".h-9.w-9.rounded-full")).toBeNull();
    });
});
