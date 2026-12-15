import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { ActiveGroup } from "@app/core/groups";
import {
    ANA_ID,
    group,
    groupPage,
    GROUP_ID,
    LUIS_ID,
    member,
    OTHER_GROUP_ID,
    trio,
} from "@app/core/groups/group-fixtures";
import { ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import type { GlobalRole } from "@app/core/auth";
import { GroupsListPageComponent } from "./groups-list-page.component";
import { baseProviders, failure, flushActive, GROUPS_URL, resetBody, settle, testAuth } from "./groups-testing";

const FAMILIA = group({ name: "Familia Gómez", description: "Gastos de la casa" });
const CASA = group({ id: OTHER_GROUP_ID, name: "Casa de playa", description: null });

async function setup(role: GlobalRole = "MEMBER", url = "/grupo") {
    const auth = testAuth(role);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "grupo", component: GroupsListPageComponent }]),
            ...baseProviders(auth, vi.fn()),
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(url);
    const el = harness.fixture.nativeElement as HTMLElement;
    return { harness, http, el, auth, fixture: harness.fixture };
}

type Env = Awaited<ReturnType<typeof setup>>;

const listRequests = (http: HttpTestingController) =>
    http.match((r) => r.url === GROUPS_URL && r.params.get("limit") === "20");

async function load(env: Env, groups = [FAMILIA, CASA], patch: Partial<{ page: number; totalPages: number }> = {}) {
    const [request] = listRequests(env.http);
    request.flush(groupPage(groups, patch));
    await settle(env.fixture);
}

async function members(env: Env, id: string, data: ReturnType<typeof trio>) {
    env.http.expectOne(`${GROUPS_URL}/${id}/miembros`).flush({ data });
    await settle(env.fixture);
}

afterEach(() => {
    TestBed.inject(ToastService).clear();
    resetBody();
});

describe("GroupsListPageComponent", () => {
    it("pide 20 por página ordenados por nombre y muestra el título con el subtítulo", async () => {
        const env = await setup();
        const [request] = listRequests(env.http);
        expect(request.request.params.get("page")).toBe("1");
        expect(request.request.params.get("sortBy")).toBe("name");
        expect(request.request.params.get("order")).toBe("asc");
        request.flush(groupPage([]));
        await settle(env.fixture);
        expect(query(env.el, "h1").textContent.trim()).toBe("Grupo familiar");
        expect(env.el.textContent).toContain("Tus grupos y los roles que tienes en cada uno.");
    });

    it("mientras carga muestra el esqueleto con aria-busy", async () => {
        const env = await setup();
        env.fixture.detectChanges();
        expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(query(env.el, "section").getAttribute("aria-busy")).toBe("true");
        await load(env);
        expect(env.el.querySelector("zx-skeleton")).toBeNull();
        expect(query(env.el, "section").getAttribute("aria-busy")).toBe("false");
    });

    it("lista nombre, descripción y fecha; rol y conteo llegan de los miembros del grupo", async () => {
        const env = await setup();
        await load(env);
        const cards = [...env.el.querySelectorAll("zx-group-card")];
        expect(cards.map((card) => card.querySelector("h2")?.textContent.trim())).toEqual([
            "Familia Gómez",
            "Casa de playa",
        ]);
        expect(cards[0]?.textContent).toContain("Gastos de la casa");
        expect(cards[0]?.textContent).toContain("Creado el");
        expect(cards[0]?.querySelector("[data-testid='roster-loading']")).not.toBeNull();
        await members(env, GROUP_ID, trio());
        await members(env, OTHER_GROUP_ID, [member(LUIS_ID, "GROUP_ADMIN"), member(ANA_ID, "MEMBER")]);
        expect(cards[0]?.textContent).toContain("Administrador");
        expect(cards[0]?.textContent).toContain("3 miembros");
        expect(cards[1]?.textContent).toContain("Miembro");
        expect(cards[1]?.textContent).toContain("2 miembros");
        expect(cards[0]?.querySelector("[data-testid='roster-loading']")).toBeNull();
    });

    it("sin descripción no hay línea de descripción", async () => {
        const env = await setup();
        await load(env, [CASA]);
        expect(env.el.querySelector("zx-group-card p.line-clamp-1")).toBeNull();
    });

    it("«Activo» solo en el hogar activo y «Hacer activo» solo en el otro; el clic cambia activeId", async () => {
        const env = await setup();
        await flushActive(env.http, [FAMILIA, CASA]);
        await load(env);
        const active = TestBed.inject(ActiveGroup);
        expect(active.activeId()).toBe(OTHER_GROUP_ID);
        const cards = [...env.el.querySelectorAll("zx-group-card")];
        expect(cards[0]?.textContent).not.toContain("Activo");
        expect(cards[1]?.textContent).toContain("Activo");
        const makeActive = [...(cards[0]?.querySelectorAll("button") ?? [])].find((b) =>
            b.textContent.includes("Hacer activo"),
        );
        expect(cards[1]?.querySelector("button")).toBeNull();
        makeActive?.click();
        await settle(env.fixture);
        expect(active.activeId()).toBe(GROUP_ID);
        expect(cards[0]?.textContent).toContain("Activo");
    });

    it("cada tarjeta enlaza a su detalle", async () => {
        const env = await setup();
        await load(env);
        const link = [...env.el.querySelectorAll("zx-group-card a")].find((a) => a.textContent.includes("Ver detalle"));
        expect(link?.getAttribute("href")).toBe(`/grupo/${GROUP_ID}`);
    });

    it("pide los miembros de a lo más 4 grupos a la vez", async () => {
        const env = await setup();
        const many = Array.from({ length: 6 }, (_, i) => group({ id: `g${String(i)}`, name: `Grupo ${String(i)}` }));
        await load(env, many);
        expect(env.http.match((r) => r.url.endsWith("/miembros"))).toHaveLength(4);
    });

    it("si falla la consulta de miembros la tarjeta se muestra sin rol ni conteo y sin error visible", async () => {
        const env = await setup();
        await load(env, [FAMILIA]);
        const { body, init } = failure(500, "internal_server_error");
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}/miembros`).flush(body, init);
        await settle(env.fixture);
        const card = query(env.el, "zx-group-card");
        expect(card.textContent).toContain("Familia Gómez");
        expect(card.textContent).not.toContain("miembros");
        expect(card.querySelector("[data-testid='roster-loading']")).toBeNull();
        expect(env.el.querySelector("zx-error-state")).toBeNull();
    });

    it("el administrador global ve la leyenda en los grupos de los que no es miembro", async () => {
        const env = await setup("HOUSEHOLD_ADMIN");
        await load(env, [FAMILIA]);
        await members(env, GROUP_ID, [member(LUIS_ID, "GROUP_ADMIN")]);
        expect(query(env.el, "[data-testid='system-admin-legend']").textContent).toContain(
            "Administras este grupo como administrador del sistema",
        );
    });

    it("quien sí es miembro no ve la leyenda", async () => {
        const env = await setup("HOUSEHOLD_ADMIN");
        await load(env, [FAMILIA]);
        await members(env, GROUP_ID, trio());
        expect(env.el.querySelector("[data-testid='system-admin-legend']")).toBeNull();
    });

    describe("estados", () => {
        it("sin grupos y con escritura ofrece «Nuevo grupo»", async () => {
            const env = await setup();
            await load(env, []);
            const empty = query(env.el, "zx-empty-state");
            expect(empty.textContent).toContain("Todavía no perteneces a ningún grupo");
            expect(query(empty, "a").getAttribute("href")).toBe("/grupo/nuevo");
        });

        it("sin grupos y sin escritura solo explica cómo aparecerá uno", async () => {
            const env = await setup("READER");
            await load(env, []);
            const empty = query(env.el, "zx-empty-state");
            expect(empty.textContent).toContain("Cuando alguien te agregue a un grupo, aparecerá aquí.");
            expect(empty.querySelector("a")).toBeNull();
        });

        it("con error 500 muestra el estado de error y «Reintentar» repite la consulta", async () => {
            const env = await setup();
            const { body, init } = failure(500, "internal_server_error");
            listRequests(env.http)[0]?.flush(body, init);
            await settle(env.fixture);
            const state = query(env.el, "zx-error-state");
            const retry = [...state.querySelectorAll("button")].find((b) => b.textContent.trim() === "Reintentar");
            retry?.click();
            await settle(env.fixture);
            expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
            await load(env, [FAMILIA]);
            expect(env.el.querySelector("zx-error-state")).toBeNull();
            expect(env.el.querySelectorAll("zx-group-card")).toHaveLength(1);
        });

        it("la respuesta tardía de un intento anterior se descarta", async () => {
            const env = await setup();
            const [first] = listRequests(env.http);
            await env.harness.navigateByUrl("/grupo?pagina=2");
            const [second] = listRequests(env.http);
            second.flush(groupPage([CASA], { page: 2, totalPages: 2 }));
            await settle(env.fixture);
            first.flush(groupPage([FAMILIA]));
            await settle(env.fixture);
            const names = [...env.el.querySelectorAll("zx-group-card h2")].map((h) => h.textContent.trim());
            expect(names).toEqual(["Casa de playa"]);
        });
    });

    describe("escritura", () => {
        it("un lector global no ve «Nuevo grupo» pero sí «Hacer activo»", async () => {
            const env = await setup("READER");
            await load(env, [FAMILIA, CASA]);
            expect(env.el.querySelector("a[href='/grupo/nuevo']")).toBeNull();
            expect(env.el.textContent).toContain("Hacer activo");
        });

        it("quien puede crear ve «Nuevo grupo» en la cabecera", async () => {
            const env = await setup();
            await load(env, [FAMILIA]);
            expect(query(env.el, "zx-page-header a[href='/grupo/nuevo']").textContent).toContain("Nuevo grupo");
        });
    });

    describe("paginación", () => {
        it("solo aparece con más de una página y cambiar de página actualiza pagina en la URL", async () => {
            const env = await setup();
            await load(env, [FAMILIA], { totalPages: 3 });
            expect(env.el.querySelector("zx-pagination")).not.toBeNull();
            const next = [...env.el.querySelectorAll<HTMLButtonElement>("zx-pagination button")].find((b) =>
                b.textContent.includes("Siguiente"),
            );
            next?.click();
            await settle(env.fixture);
            expect(TestBed.inject(Router).url).toBe("/grupo?pagina=2");
            const [request] = listRequests(env.http);
            expect(request.request.params.get("page")).toBe("2");
        });

        it("con una sola página no hay paginación", async () => {
            const env = await setup();
            await load(env);
            expect(env.el.querySelector("zx-pagination")).toBeNull();
        });

        it("una página mayor que totalPages lleva a la última", async () => {
            const env = await setup("MEMBER", "/grupo?pagina=9");
            await load(env, [], { page: 9, totalPages: 3 });
            await settle(env.fixture);
            expect(TestBed.inject(Router).url).toBe("/grupo?pagina=3");
            expect(listRequests(env.http)[0]?.request.params.get("page")).toBe("3");
        });
    });

    describe("movimiento", () => {
        it("las tarjetas entran escalonadas", async () => {
            const env = await setup();
            await load(env);
            const items = [...env.el.querySelectorAll<HTMLElement>("ul > li.zx-item-in")];
            expect(items.map((item) => item.style.getPropertyValue("--zx-index"))).toEqual(["0", "1"]);
        });

        it("al darse de baja un grupo su tarjeta sale con la animación de elemento", async () => {
            const env = await setup();
            await flushActive(env.http, [FAMILIA, CASA]);
            await load(env);
            TestBed.inject(ActiveGroup).drop(GROUP_ID);
            env.fixture.detectChanges();
            await settle(env.fixture);
            const items = [...env.el.querySelectorAll("li")];
            const removed = items.find((li) => li.querySelector("h2")?.textContent.trim() === "Familia Gómez");
            expect(removed === undefined || removed.classList.contains("zx-item-out")).toBe(true);
            const kept = items.find((li) => li.querySelector("h2")?.textContent.trim() === "Casa de playa");
            expect(kept?.classList.contains("zx-item-out")).toBe(false);
        });
    });
});
