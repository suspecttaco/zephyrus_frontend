import { TestBed } from "@angular/core/testing";
import { InstallmentDetailSkeletonComponent } from "./installment-detail-skeleton.component";
import { InstallmentFormSkeletonComponent } from "./installment-form-skeleton.component";

describe("esqueletos de compra a plazos", () => {
    it("el del detalle es un estado de carga con una sola región anunciada y cuatro cifras, sin título", () => {
        const fixture = TestBed.createComponent(InstallmentDetailSkeletonComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        expect(el.getAttribute("role")).toBe("status");
        expect(el.getAttribute("aria-busy")).toBe("true");
        expect(el.querySelectorAll(".sr-only")).toHaveLength(1);
        expect(el.querySelectorAll("[aria-hidden='true']")).toHaveLength(4);
        expect(el.querySelectorAll("h1, h2")).toHaveLength(0);
        expect(el.querySelectorAll(".grid.lg\\:grid-cols-4 > div")).toHaveLength(4);
        expect(el.querySelector(".zx-skeleton-block")).not.toBeNull();
    });

    it("el del formulario dibuja la lista de tarjetas solo si se le pide", () => {
        const fixture = TestBed.createComponent(InstallmentFormSkeletonComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        expect(el.getAttribute("role")).toBe("status");
        expect(el.querySelectorAll(".sm\\:grid-cols-3 > div")).toHaveLength(3);
        expect(el.querySelectorAll(".rounded-full.h-11")).toHaveLength(5);
        fixture.componentRef.setInput("withCards", false);
        fixture.detectChanges();
        expect(el.querySelectorAll(".sm\\:grid-cols-3")).toHaveLength(0);
    });
});
