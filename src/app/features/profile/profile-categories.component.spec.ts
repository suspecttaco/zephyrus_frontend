import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { category, categoryList, ownCategoryId, personalCategories } from "@app/core/categories/categories-testing";
import { realCategories } from "@app/testing/categories-stub";
import { query, spacedText } from "@app/testing/dom";
import { ProfileCategoriesComponent } from "./profile-categories.component";

async function open(role: GlobalRole = "MEMBER") {
    realCategories();
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { user: () => ({ id: "1" }), role: () => role } },
        ],
    });
    const fixture = TestBed.createComponent(ProfileCategoriesComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne("/api/v1/categorias").flush(
        categoryList([
            ...personalCategories(),
            category(ownCategoryId(1), "Mascotas"),
            category(ownCategoryId(2), "Vacaciones", { archived: true }),
        ]),
    );
    for (let i = 0; i < 4; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        fixture.detectChanges();
    }
    const el = fixture.nativeElement as HTMLElement;
    return { el, names: () => [...el.querySelectorAll("[data-testid='category-name']")].map(spacedText) };
}

describe("zx-profile-categories (F69 R1, R3, R8, R12)", () => {
    it("muestra las personales activas en orden con descripción, total, buscador y ancla", async () => {
        const v = await open();
        expect(query(v.el, "section").getAttribute("aria-label")).toBe("Categorías personales");
        expect(query(v.el, "h2").textContent.trim()).toBe("Categorías");
        expect(v.el.textContent).toContain("Las categorías de tus movimientos, pagos recurrentes y compras a plazos.");
        expect(query(v.el, "[data-testid='total']").textContent.trim()).toBe("7 categorías");
        expect(v.names()).toEqual([
            "Supermercado",
            "Renta",
            "Transporte",
            "Servicios",
            "Entretenimiento",
            "Otro",
            "Mascotas",
        ]);
        expect(v.el.querySelector("#categorias")).not.toBeNull();
        expect(v.el.querySelector("[data-testid='new-category']")).not.toBeNull();
        expect(v.el.querySelectorAll("[data-testid='remove']")).toHaveLength(6);
        expect(v.el.querySelector("[data-testid='archived']")).not.toBeNull();
    });

    it("la Lectora las ve sin ninguna acción ni archivadas", async () => {
        const v = await open("READER");
        expect(v.names()).toHaveLength(7);
        for (const id of ["new-category", "rename", "remove", "archived"]) {
            expect(v.el.querySelector(`[data-testid='${id}']`)).toBeNull();
        }
    });
});
