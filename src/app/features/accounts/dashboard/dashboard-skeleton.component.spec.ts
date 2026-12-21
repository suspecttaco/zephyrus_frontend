import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { DashboardSkeletonComponent } from "./dashboard-skeleton.component";

describe("DashboardSkeletonComponent", () => {
    it("repite los bloques del tablero con las mismas rejillas y se anuncia como carga", () => {
        const fixture = TestBed.createComponent(DashboardSkeletonComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        expect(el.getAttribute("role")).toBe("status");
        expect(el.getAttribute("aria-busy")).toBe("true");
        expect(query(el, ".sr-only").textContent.trim()).not.toBe("");
        const board = query(el, "[data-testid='skeleton-board']");
        expect(board.className).toContain("md:grid-cols-12");
        expect(el.querySelectorAll("[data-testid^='skeleton-']:not([data-testid='skeleton-board'])")).toHaveLength(7);
        expect(query(el, "[data-testid='skeleton-rings']").className).toContain("md:hidden");
        expect(query(el, "[data-testid='skeleton-accounts']").querySelectorAll(".h-\\[134px\\]")).toHaveLength(2);
        const hero = query(el, "[data-testid='skeleton-hero']");
        expect(hero.firstElementChild?.className).toContain("xl:flex-row");
        expect(hero.innerHTML).toContain("xl:w-48");
        expect(query(el, "[data-testid='skeleton-agenda']").className).toContain("xl:min-h-[380px]");
        expect(el.querySelectorAll(".zx-skeleton-block").length).toBeGreaterThan(40);
    });
});
