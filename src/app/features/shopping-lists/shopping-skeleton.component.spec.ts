import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { ShoppingSkeletonComponent } from "./shopping-skeleton.component";

type Kind = "opening" | "cards" | "summary" | "rows";

@Component({
    imports: [ShoppingSkeletonComponent],
    template: `<zx-shopping-skeleton [kind]="kind()" />`,
})
class HostComponent {
    readonly kind = signal<Kind>("rows");
}

function render(kind: Kind) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.kind.set(kind);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("ShoppingSkeletonComponent", () => {
    it.each(["opening", "cards", "summary", "rows"] as const)(
        "%s se anuncia como ocupado y es decorativo por dentro",
        (kind) => {
            const host = query(render(kind), "zx-shopping-skeleton");
            expect(host.getAttribute("role")).toBe("status");
            expect(host.getAttribute("aria-busy")).toBe("true");
            expect(host.querySelector("[aria-hidden='true'] .zx-skeleton-block")).not.toBeNull();
        },
    );

    it("las tarjetas repiten el grid de dos columnas y las filas se separan con línea", () => {
        expect(render("cards").querySelector(".md\\:grid-cols-2")?.children).toHaveLength(4);
        TestBed.resetTestingModule();
        expect(render("rows").querySelector(".divide-y")?.children.length).toBeGreaterThanOrEqual(3);
    });
});
