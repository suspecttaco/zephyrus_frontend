import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { CutoffsSkeletonComponent } from "./cutoffs-skeleton.component";

describe("CutoffsSkeletonComponent", () => {
    it("anuncia la carga una sola vez y repite la estructura de la tarjeta: título, importe, barra h-2 y dos botones", () => {
        const fixture = TestBed.createComponent(CutoffsSkeletonComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        expect(el.getAttribute("aria-busy")).toBe("true");
        expect(el.getAttribute("role")).toBe("status");
        expect(el.querySelectorAll(".sr-only")).toHaveLength(1);
        const cards = el.querySelectorAll("[aria-hidden='true']");
        expect(cards).toHaveLength(2);
        for (const card of cards) {
            for (const name of ["rounded-lg", "p-gutter-lg", "sm:p-gutter-xl", "gap-gutter-md"]) {
                expect(card.classList.contains(name), name).toBe(true);
            }
            expect(card.querySelector(".h-2.rounded-full")).not.toBeNull();
            expect(card.querySelectorAll(".h-11.rounded-full")).toHaveLength(2);
        }
        expect(query(el, ".zx-skeleton-block")).toBeDefined();
    });
});
