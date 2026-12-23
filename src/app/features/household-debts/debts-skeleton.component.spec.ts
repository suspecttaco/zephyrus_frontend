import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { DebtsSkeletonComponent } from "./debts-skeleton.component";

type Kind = "opening" | "summary" | "rows" | "detail";

@Component({
    imports: [DebtsSkeletonComponent],
    template: `<zx-debts-skeleton [kind]="kind()" />`,
})
class HostComponent {
    readonly kind = signal<Kind>("opening");
}

function render(kind: Kind) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.kind.set(kind);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("DebtsSkeletonComponent", () => {
    it.each(["opening", "summary", "rows", "detail"] as const)(
        "%s se anuncia como ocupado y es decorativo por dentro",
        (kind) => {
            const host = query(render(kind), "zx-debts-skeleton");
            expect(host.getAttribute("role")).toBe("status");
            expect(host.getAttribute("aria-busy")).toBe("true");
            expect(host.querySelector("[aria-hidden='true']")).not.toBeNull();
            expect(host.querySelector(".zx-skeleton-block")).not.toBeNull();
        },
    );

    it("lleva una etiqueta de carga solo para lectores de pantalla", () => {
        expect(query(render("rows"), ".sr-only").textContent).toContain("Cargando");
    });
});
