import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { BalancesSkeletonComponent } from "./balances-skeleton.component";

type Kind = "opening" | "cards" | "plan" | "summary" | "share" | "lines";

@Component({
    imports: [BalancesSkeletonComponent],
    template: `<zx-balances-skeleton [kind]="kind()" />`,
})
class HostComponent {
    readonly kind = signal<Kind>("lines");
}

function render(kind: Kind) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.kind.set(kind);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("BalancesSkeletonComponent", () => {
    it.each(["opening", "cards", "plan", "summary", "share", "lines"] as const)(
        "%s se anuncia como ocupado y sus bloques son decorativos",
        (kind) => {
            const host = query(render(kind), "zx-balances-skeleton");
            expect(host.getAttribute("role")).toBe("status");
            expect(host.getAttribute("aria-busy")).toBe("true");
            expect(host.querySelector("[aria-hidden='true']")).not.toBeNull();
            expect(host.querySelector(".zx-skeleton-block")).not.toBeNull();
        },
    );

    it("cards muestra la rejilla de dos columnas del escritorio", () => {
        expect(render("cards").querySelector(".md\\:grid-cols-2")).not.toBeNull();
    });

    it("opening deja la barra de pestañas del mismo alto que la real", () => {
        expect(render("opening").querySelector(".md\\:h-\\[46px\\]")).not.toBeNull();
    });
});
