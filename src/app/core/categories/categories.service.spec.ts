import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "../api";
import { realCategories } from "../../testing/categories-stub";
import { AuthService } from "../auth";
import { ANA_ID, GROUP_ID, LUIS_ID, OTHER_GROUP_ID } from "../groups/group-fixtures";
import { categoriesUrl, category, categoryList, householdCategories, ownCategoryId } from "./categories-testing";
import { Categories } from "./categories.service";
import type { CategoryScope } from "./category-model";

const HOME: CategoryScope = { kind: "household", groupId: GROUP_ID };
const OTHER_HOME: CategoryScope = { kind: "household", groupId: OTHER_GROUP_ID };
const PERSONAL: CategoryScope = { kind: "personal" };

function setup() {
    const user = signal<{ id: string } | null>({ id: ANA_ID });
    realCategories();
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { user } },
        ],
    });
    return { user, categories: TestBed.inject(Categories), http: TestBed.inject(HttpTestingController) };
}

const tick = async () => {
    TestBed.tick();
    for (let i = 0; i < 6; i++) {
        await Promise.resolve();
    }
};

const down = [{ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" }] as const;

describe("Categories (F69 R14, R27, R28)", () => {
    it("cada ámbito pide su ruta y no comparte categorías con los demás", async () => {
        const { categories, http } = setup();
        categories.load(HOME);
        categories.load(OTHER_HOME);
        categories.load(PERSONAL);
        http.expectOne(categoriesUrl(HOME)).flush(categoryList(householdCategories(["Alimentos"])));
        http.expectOne(categoriesUrl(OTHER_HOME)).flush(categoryList(householdCategories(["Renta", "Salud"])));
        http.expectOne(categoriesUrl(PERSONAL)).flush(categoryList([]));
        await tick();
        expect(categories.state(HOME).items.map((item) => item.name)).toEqual(["Alimentos"]);
        expect(categories.state(OTHER_HOME).items.map((item) => item.name)).toEqual(["Renta", "Salud"]);
        expect(categories.state(PERSONAL).items).toEqual([]);
        expect(categories.state(PERSONAL).status).toBe("ready");
        expect(categories.state(HOME).limit).toBe(15);
    });

    it("no duplica una petición en vuelo y al reabrir vuelve a pedir sin vaciar lo mostrado", async () => {
        const { categories, http } = setup();
        categories.load(HOME);
        categories.load(HOME);
        http.expectOne(categoriesUrl(HOME)).flush(categoryList());
        await tick();
        categories.load(HOME);
        expect(categories.state(HOME).status).toBe("ready");
        expect(categories.state(HOME).items).toHaveLength(7);
        http.expectOne(categoriesUrl(HOME)).flush(...down);
        await tick();
        expect(categories.state(HOME).status).toBe("ready");
        expect(categories.state(HOME).items).toHaveLength(7);
    });

    it("una primera carga fallida queda en error y load la reintenta", async () => {
        const { categories, http } = setup();
        categories.load(HOME);
        http.expectOne(categoriesUrl(HOME)).flush(...down);
        await tick();
        expect(categories.state(HOME).status).toBe("error");
        categories.load(HOME);
        expect(categories.state(HOME).status).toBe("loading");
        http.expectOne(categoriesUrl(HOME)).flush(categoryList());
        await tick();
        expect(categories.state(HOME).status).toBe("ready");
    });

    it("una respuesta anterior que llega tarde se descarta", async () => {
        const { categories, http } = setup();
        categories.load(HOME);
        const first = http.expectOne(categoriesUrl(HOME));
        void categories.refresh(HOME);
        const second = http.expectOne(categoriesUrl(HOME));
        second.flush(categoryList([category(ownCategoryId(1), "Nueva")]));
        await tick();
        first.flush(categoryList([category(ownCategoryId(2), "Vieja")]));
        await tick();
        expect(categories.state(HOME).items.map((item) => item.name)).toEqual(["Nueva"]);
    });

    it("al cambiar de persona se vacía todo y se ignora lo que estaba en vuelo", async () => {
        const { categories, http, user } = setup();
        categories.load(PERSONAL);
        http.expectOne(categoriesUrl(PERSONAL)).flush(categoryList());
        await tick();
        categories.load(HOME);
        const pending = http.expectOne(categoriesUrl(HOME));
        user.set({ id: LUIS_ID });
        await tick();
        pending.flush(categoryList());
        await tick();
        expect(categories.state(PERSONAL).status).toBe("idle");
        expect(categories.state(HOME).status).toBe("idle");
        expect(categories.state(HOME).items).toEqual([]);
        categories.load(HOME);
        http.expectOne(categoriesUrl(HOME));
    });
});
