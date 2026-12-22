import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { ExpensesSkeletonComponent } from "./expenses-skeleton.component";

@Component({
    imports: [ExpensesSkeletonComponent],
    template: `<zx-expenses-skeleton [kind]="kind()" />`,
})
class HostComponent {
    readonly kind = signal<"page" | "rows" | "detail">("page");
}

function render(kind: "page" | "rows" | "detail") {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.kind.set(kind);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("ExpensesSkeletonComponent", () => {
    it.each(["page", "rows", "detail"] as const)("%s se anuncia como ocupado y es decorativo por dentro", (kind) => {
        const el = render(kind);
        const host = query(el, "zx-expenses-skeleton");
        expect(host.getAttribute("role")).toBe("status");
        expect(host.getAttribute("aria-busy")).toBe("true");
        expect(host.querySelector("[aria-hidden='true']")).not.toBeNull();
        expect(host.querySelector(".zx-skeleton-block")).not.toBeNull();
    });

    it("rows repite filas con icono de 44 px", () => {
        const el = render("rows");
        const icons = el.querySelectorAll(".h-11.w-11.rounded-full");
        expect(icons.length).toBeGreaterThanOrEqual(3);
    });

    it("detail dibuja el resumen de 48 px y dos bloques de lista", () => {
        const el = render("detail");
        expect(el.querySelector(".h-12.w-12.rounded-full")).not.toBeNull();
        expect(el.querySelectorAll(".lg\\:grid-cols-2 > div")).toHaveLength(2);
    });
});
