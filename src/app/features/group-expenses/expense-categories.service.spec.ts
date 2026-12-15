import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ANA_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { ALIMENTOS_ID, categoryPage } from "./expense-fixtures";
import { ExpenseCategories } from "./expense-categories.service";

const URL = "/api/v1/categoriagastos";

function setup() {
    const user = signal<{ id: string } | null>({ id: ANA_ID });
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { user } },
        ],
    });
    return { user, categories: TestBed.inject(ExpenseCategories), http: TestBed.inject(HttpTestingController) };
}

const tick = async () => {
    TestBed.tick();
    for (let i = 0; i < 4; i++) {
        await Promise.resolve();
    }
};

describe("ExpenseCategories", () => {
    it("carga una sola vez por sesión aunque se pida varias veces", async () => {
        const { categories, http } = setup();
        categories.load();
        categories.load();
        http.expectOne((r) => r.url === URL).flush(categoryPage());
        await tick();
        categories.load();
        http.expectNone(URL);
        expect(categories.status()).toBe("ready");
        expect(categories.categories()).toHaveLength(7);
        expect(categories.byId(ALIMENTOS_ID)?.name).toBe("Alimentos");
        expect(categories.byId("x")).toBeUndefined();
    });

    it("al cambiar de usuario se vacía y vuelve a pedir", async () => {
        const { categories, http, user } = setup();
        categories.load();
        http.expectOne((r) => r.url === URL).flush(categoryPage());
        await tick();
        user.set({ id: LUIS_ID });
        await tick();
        expect(categories.categories()).toBeNull();
        expect(categories.status()).toBe("idle");
        categories.load();
        http.expectOne((r) => r.url === URL).flush(categoryPage());
    });

    it("un error deja status error y load reintenta", async () => {
        const { categories, http } = setup();
        categories.load();
        http.expectOne((r) => r.url === URL).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
        await tick();
        expect(categories.status()).toBe("error");
        categories.load();
        expect(categories.status()).toBe("loading");
        http.expectOne((r) => r.url === URL).flush(categoryPage());
        await tick();
        expect(categories.status()).toBe("ready");
    });
});
