import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { of, Subject, throwError } from "rxjs";
import { ApiError, errorInterceptor } from "@app/core/api";
import { GROUP_ID } from "@app/core/groups/group-fixtures";
import { ITEM_ID, LIST_ID, pendingItem, shoppingList } from "./shopping-fixtures";
import { ShoppingApi } from "./shopping-api.service";
import { ShoppingMutations } from "./shopping-mutations.service";
import { classify, SingleFlight } from "./shopping-outcome";
import { LISTS_URL, params } from "./shopping-testing";

function api() {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    return { api: TestBed.inject(ShoppingApi), http: TestBed.inject(HttpTestingController) };
}

afterEach(() => {
    TestBed.resetTestingModule();
});

describe("ShoppingApi (R3, R4, R5, R6)", () => {
    it("lista con los parámetros exactos y «estado» solo si se elige", () => {
        const { api: service, http } = api();
        service.lists(GROUP_ID, { status: null, page: 1 }).subscribe();
        service.lists(GROUP_ID, { status: "OPEN", page: 3 }).subscribe();
        const [plain, filtered] = http.match((r) => r.url === LISTS_URL) as [TestRequest, TestRequest];
        expect(params(plain)).toEqual({ grupo: GROUP_ID, sortBy: "createdAt", order: "desc", limit: "20", page: "1" });
        expect(params(filtered)).toEqual({
            grupo: GROUP_ID,
            sortBy: "createdAt",
            order: "desc",
            limit: "20",
            page: "3",
            estado: "OPEN",
        });
    });

    it("lee la lista y sus ítems; «comprado» solo si se pide", () => {
        const { api: service, http } = api();
        service.list(LIST_ID).subscribe();
        service.items(LIST_ID, { purchased: undefined, page: 1 }).subscribe();
        service.items(LIST_ID, { purchased: false, page: 2 }).subscribe();
        expect(http.expectOne(`${LISTS_URL}/${LIST_ID}`).request.method).toBe("GET");
        const items = http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}/items`);
        expect(params(items[0])).toEqual({ sortBy: "createdAt", order: "asc", limit: "50", page: "1" });
        expect(params(items[1])).toMatchObject({ comprado: "false", page: "2" });
    });

    it("las tres escrituras usan POST con cuerpo exacto y sin cabecera de idempotencia", () => {
        const { api: service, http } = api();
        service.createList(GROUP_ID, "Súper").subscribe();
        service.addItem(LIST_ID, { name: "Leche", quantity: 2 }).subscribe();
        service.purchase(LIST_ID, ITEM_ID, 4550).subscribe();
        const create = http.expectOne((r) => r.url === LISTS_URL && r.method === "POST");
        expect(create.request.body).toEqual({ groupId: GROUP_ID, name: "Súper" });
        const add = http.expectOne(`${LISTS_URL}/${LIST_ID}/items`);
        expect(add.request.body).toEqual({ name: "Leche", quantity: 2 });
        const buy = http.expectOne(`${LISTS_URL}/${LIST_ID}/items/${ITEM_ID}/comprar`);
        expect(buy.request.method).toBe("POST");
        expect(buy.request.body).toEqual({ priceInCents: 4550 });
        for (const request of [create, add, buy]) {
            expect(request.request.headers.has("Idempotency-Key")).toBe(false);
        }
        http.expectNone((r) => r.method === "PATCH" || r.method === "DELETE");
    });
});

describe("classify y SingleFlight (R10)", () => {
    const error = (
        status: number,
        code: ConstructorParameters<typeof ApiError>[1],
        details: { field: string; message: string }[] = [],
    ) => new ApiError(status, code, "texto del servidor que no cuenta", details);

    it.each([
        [error(400, "invalid_request", [{ field: "name", message: "x" }]), "invalid"],
        [error(400, "invalid_request"), "unknown"],
        [error(403, "forbidden"), "forbidden"],
        [error(404, "not_found"), "notFound"],
        [error(409, "conflict"), "conflict"],
        [error(429, "too_many_requests"), "unknown"],
        [error(500, "internal_server_error"), "unknown"],
        [error(503, "service_unavailable"), "unknown"],
        [new Error("red"), "unknown"],
    ] as const)("%o → %s", (failure, kind) => {
        expect(classify(failure).kind).toBe(kind);
    });

    it("decide por el estado, no por el mensaje", () => {
        const misleading = new ApiError(403, "forbidden", "Conflict: already purchased");
        expect(classify(misleading).kind).toBe("forbidden");
    });

    it("el 400 trae los campos agrupados", () => {
        const failure = classify(error(400, "invalid_request", [{ field: "priceInCents", message: "m" }]));
        expect(failure.kind === "invalid" && failure.fields.get("priceInCents")).toEqual(["m"]);
    });

    it("un segundo disparo con el primero en vuelo comparte su promesa y suelta la clave al terminar", async () => {
        const flights = new SingleFlight();
        const source = new Subject<number>();
        let calls = 0;
        const send = () => {
            calls += 1;
            return source;
        };
        const first = flights.run("k", send);
        const second = flights.run("k", send);
        expect(flights.busy("k")).toBe(true);
        expect(first).toBe(second);
        source.next(7);
        source.complete();
        expect(await first).toEqual({ kind: "ok", value: 7 });
        expect(calls).toBe(1);
        expect(flights.busy("k")).toBe(false);
        expect(await flights.run("k", () => throwError(() => error(409, "conflict")))).toEqual({ kind: "conflict" });
        expect(await flights.run("k", () => of(1))).toEqual({ kind: "ok", value: 1 });
    });
});

describe("ShoppingMutations", () => {
    it("un vuelo por clave: dos toques sincrónicos mandan un solo POST", async () => {
        const { http } = api();
        const mutations = TestBed.inject(ShoppingMutations);
        const first = mutations.createList(GROUP_ID, "Súper");
        const second = mutations.createList(GROUP_ID, "Súper");
        expect(mutations.busy(`list:${GROUP_ID}`)).toBe(true);
        const requests = http.match((r) => r.url === LISTS_URL && r.method === "POST");
        expect(requests).toHaveLength(1);
        requests[0]?.flush(shoppingList({ name: "Súper" }));
        expect(await first).toEqual(await second);
    });

    it("las claves son por lista, por ítem y por hogar", () => {
        const { http } = api();
        const mutations = TestBed.inject(ShoppingMutations);
        void mutations.addItem(LIST_ID, { name: "A" });
        void mutations.purchase(LIST_ID, ITEM_ID, 100);
        expect(mutations.busy(`item:${LIST_ID}`)).toBe(true);
        expect(mutations.busy(`buy:${ITEM_ID}`)).toBe(true);
        expect(mutations.busy("buy:otro")).toBe(false);
        http.match(() => true).forEach((r) => {
            r.flush(pendingItem());
        });
    });

    it("la lista recién creada se consume una sola vez", () => {
        api();
        const mutations = TestBed.inject(ShoppingMutations);
        mutations.markCreated(LIST_ID);
        expect(mutations.consumeCreated("otra")).toBe(false);
        expect(mutations.consumeCreated(LIST_ID)).toBe(true);
        expect(mutations.consumeCreated(LIST_ID)).toBe(false);
    });
});
