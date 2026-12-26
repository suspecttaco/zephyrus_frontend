import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { translateValidationMessage } from "@app/core/api";
import { CategoriesApi } from "./categories-api.service";
import { CategoryMutations } from "./category-mutations.service";
import { CATEGORY_MESSAGES, CATEGORY_TEXTS } from "./category-texts";

function must<T>(value: T | undefined): T {
    if (value === undefined) {
        throw new Error("Se esperaba una petición");
    }
    return value;
}

function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return TestBed.inject(HttpTestingController);
}

describe("servicios de categorías", () => {
    it("la lista manda orden, límite, página y q solo si hay búsqueda", () => {
        const http = setup();
        const api = TestBed.inject(CategoriesApi);
        api.list(1, null).subscribe();
        api.list(2, "ali").subscribe();
        const [plain, searched] = http.match((r) => r.url.endsWith("/categoriagastos"));
        expect(must(plain).request.params.has("q")).toBe(false);
        expect(must(searched).request.params.get("q")).toBe("ali");
        expect(must(searched).request.params.get("page")).toBe("2");
    });

    it("las categorías usan una clave por id y otra para el alta", () => {
        const http = setup();
        const mutations = TestBed.inject(CategoryMutations);
        void mutations.rename("c1", "Nuevo");
        void mutations.rename("c1", "Nuevo");
        void mutations.create("Otra");
        void mutations.remove("c2");
        expect(http.match((r) => r.method === "PATCH")).toHaveLength(1);
        expect(http.match((r) => r.method === "POST")).toHaveLength(1);
        expect(http.match((r) => r.method === "DELETE")).toHaveLength(1);
    });
});

describe("textos de categorías", () => {
    it("el total concuerda en número y los mensajes del servidor sobre «name» tienen traducción", () => {
        expect(CATEGORY_TEXTS.total(1)).toBe("1 categoría");
        expect(CATEGORY_TEXTS.total(3)).toBe("3 categorías");
        expect(translateValidationMessage("name", "Required.", CATEGORY_MESSAGES)).toBe("Escribe un nombre.");
        expect(translateValidationMessage("name", "Must be at most 200 characters.", CATEGORY_MESSAGES)).toBe(
            "El nombre puede tener hasta 200 caracteres.",
        );
    });
});
