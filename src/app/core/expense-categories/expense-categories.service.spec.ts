import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "../api";
import { AuthService } from "../auth";
import { ANA_ID, LUIS_ID } from "../groups/group-fixtures";
import { ExpenseCategories } from "./expense-categories.service";

const URL = "/api/v1/categoriagastos";
const NAMES = ["Alimentos", "Renta", "Servicios", "Transporte", "Entretenimiento", "Salud", "Otros"];
const ALIMENTOS_ID = "c0000000-0000-4000-8000-000000000001";

function categoryPage() {
    const data = NAMES.map((name, index) => ({
        id: `c0000000-0000-4000-8000-00000000000${String(index + 1)}`,
        name,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
    }));
    return { data, page: 1, limit: 100, total: data.length, totalPages: 1 };
}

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

    describe("reload", () => {
        async function loaded() {
            const env = setup();
            env.categories.load();
            env.http.expectOne((r) => r.url === URL).flush(categoryPage());
            await tick();
            return env;
        }

        it("conserva la lista y el estado mientras llega la nueva y luego la reemplaza", async () => {
            const { categories, http } = await loaded();
            categories.reload();
            expect(categories.status()).toBe("ready");
            expect(categories.categories()).toHaveLength(7);
            const page = categoryPage();
            http.expectOne((r) => r.url === URL).flush({ ...page, data: [...page.data.slice(0, 2)] });
            await tick();
            expect(categories.categories()).toHaveLength(2);
        });

        it("si falla no vacía lo mostrado", async () => {
            const { categories, http } = await loaded();
            categories.reload();
            http.expectOne((r) => r.url === URL).flush({}, { status: 500, statusText: "e" });
            await tick();
            expect(categories.status()).toBe("ready");
            expect(categories.categories()).toHaveLength(7);
        });

        it("descarta una respuesta tardía de una recarga anterior", async () => {
            const { categories, http } = await loaded();
            categories.reload();
            categories.reload();
            const [first, second] = http.match((r) => r.url === URL);
            const page = categoryPage();
            second.flush({ ...page, data: page.data.slice(0, 3) });
            await tick();
            first.flush({ ...page, data: page.data.slice(0, 1) });
            await tick();
            expect(categories.categories()).toHaveLength(3);
        });
    });
});
