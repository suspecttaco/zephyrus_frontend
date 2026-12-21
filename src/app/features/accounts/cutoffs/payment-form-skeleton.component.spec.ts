import { TestBed } from "@angular/core/testing";
import { PaymentFormSkeletonComponent } from "./payment-form-skeleton.component";

describe("PaymentFormSkeletonComponent", () => {
    it("es un estado de carga con una sola región anunciada y bloques que no dependen de datos ausentes", () => {
        const fixture = TestBed.createComponent(PaymentFormSkeletonComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        expect(el.getAttribute("role")).toBe("status");
        expect(el.getAttribute("aria-busy")).toBe("true");
        expect(el.querySelectorAll(".sr-only")).toHaveLength(1);
        expect(el.querySelectorAll("h1, h2")).toHaveLength(0);
        expect(el.querySelectorAll(".sm\\:grid-cols-3 > div")).toHaveLength(3);
        expect(el.querySelectorAll(".sm\\:grid-cols-2 > div")).toHaveLength(2);
        expect(el.querySelector(".zx-skeleton-block")).not.toBeNull();
    });
});
