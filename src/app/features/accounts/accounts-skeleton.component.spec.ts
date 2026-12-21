import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { AccountsSkeletonComponent } from "./accounts-skeleton.component";

describe("AccountsSkeletonComponent", () => {
    it("repite las tres secciones de la lista con filas de 12 columnas y barra de 8 px, y se anuncia como carga", () => {
        const fixture = TestBed.createComponent(AccountsSkeletonComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        expect(el.getAttribute("role")).toBe("status");
        expect(el.getAttribute("aria-busy")).toBe("true");
        expect(query(el, ".sr-only").textContent.trim()).not.toBe("");
        const credit = query(el, "[data-testid='accounts-skeleton-CREDIT']");
        expect(credit.className).toContain("lg:col-span-2");
        expect(credit.querySelectorAll(".lg\\:grid-cols-12")).toHaveLength(3);
        expect(credit.querySelector(".h-2.w-full")).not.toBeNull();
        expect(el.querySelector("[data-testid='accounts-skeleton-DEBIT']")).not.toBeNull();
        expect(el.querySelector("[data-testid='accounts-skeleton-CASH']")).not.toBeNull();
        expect(el.querySelectorAll(".zx-skeleton-block").length).toBeGreaterThan(40);
    });
});
