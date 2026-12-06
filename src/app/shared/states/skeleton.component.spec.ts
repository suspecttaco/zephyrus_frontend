import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { SkeletonComponent, type SkeletonKind } from "./skeleton.component";

@Component({
    imports: [SkeletonComponent],
    template: `<zx-skeleton [kind]="kind()" [rows]="rows()" />`,
})
class HostComponent {
    readonly kind = signal<SkeletonKind>("card");
    readonly rows = signal(3);
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return { fixture, host: fixture.componentInstance, root: fixture.nativeElement as HTMLElement };
}

describe("SkeletonComponent", () => {
    it("anuncia la carga: role=status, aria-busy y «Cargando…» solo para lectores de pantalla", () => {
        const { root } = setup();
        const host = query(root, "zx-skeleton");
        expect(host.getAttribute("role")).toBe("status");
        expect(host.getAttribute("aria-busy")).toBe("true");
        const label = query(root, ".sr-only");
        expect(label.textContent.trim()).toBe("Cargando…");
        expect(root.querySelectorAll(".sr-only").length).toBe(1);
    });

    it("los bloques pulsan con la clase de movimiento y son decorativos", () => {
        const { root } = setup();
        const blocks = root.querySelectorAll(".zx-skeleton-block");
        expect(blocks.length).toBeGreaterThan(0);
        expect(query(root, "[aria-hidden='true']")).toBeTruthy();
    });

    it.each([
        ["card", 3, 4],
        ["card", 1, 2],
        ["list", 2, 6],
        ["list", 4, 12],
        ["table", 5, 6],
    ] as const)("kind %s con %i filas pinta %i bloques", (kind, rows, blocks) => {
        const { fixture, host, root } = setup();
        host.kind.set(kind);
        host.rows.set(rows);
        fixture.detectChanges();
        expect(root.querySelectorAll(".zx-skeleton-block").length).toBe(blocks);
    });
});
