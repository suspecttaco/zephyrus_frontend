import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { ActiveGroup } from "@app/core/groups";
import { HeaderContext } from "@app/shared";
import { ANA_ID, group, GROUP_ID, LUIS_ID, OTHER_GROUP_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { LIST_2_ID, LIST_ID, listPage, shoppingList, threeLists } from "./shopping-fixtures";
import {
    allByTestId,
    byTestId,
    flushGroups,
    LIST_TABLE,
    LISTS_URL,
    must,
    open,
    params,
    resetBody,
    settle,
    setup,
    text,
} from "./shopping-testing";

const openLists = (lists = listPage(threeLists()), options = {}, replies = {}, url = "/listas") =>
    open(url, LIST_TABLE(lists), options, replies);

afterEach(() => {
    resetBody();
});

describe("ListsPage: marco y estados (R2)", () => {
    it("muestra h1, ayuda, hogar, «Actualizar» y la ayuda de frescura", async () => {
        const env = await openLists();
        expect(env.el.querySelectorAll("h1")).toHaveLength(1);
        expect(text(env.el.querySelector("h1"))).toBe("Listas compartidas");
        expect(text(byTestId(env.el, "help"))).toBe(
            "Los productos que el hogar necesita comprar; cualquiera que escriba en el hogar los agrega y los marca.",
        );
        expect(text(byTestId(env.el, "shopping-kicker"))).toBe("Hogar · Familia Gómez");
        expect(text(byTestId(env.el, "refresh"))).toContain("Actualizar");
        expect(text(byTestId(env.el, "new-list"))).toContain("Nueva lista");
        expect(text(byTestId(env.el, "refresh-help"))).toBe(
            "Otras personas pueden haber agregado productos; actualiza para verlos",
        );
        expect(text(byTestId(env.el, "updated-at"))).toMatch(/^Actualizado a las \d{2}:\d{2}$/);
        const filters = must(env.el.querySelector("section[aria-label='Filtros de listas']"));
        expect(filters.contains(byTestId(env.el, "refresh-help"))).toBe(true);
        expect(filters.contains(byTestId(env.el, "updated-at"))).toBe(true);
    });

    it("«Volver al grupo» lleva al panel del hogar activo y la cabecera móvil dice «Volver a hogar»", async () => {
        const env = await openLists();
        expect(byTestId(env.el, "back-to-group")?.getAttribute("href")).toBe(`/grupo/${GROUP_ID}`);
        expect(text(byTestId(env.el, "back-to-group"))).toContain("Volver al grupo");
        const context = TestBed.inject(HeaderContext).value();
        expect(context?.title).toBe("Listas compartidas");
        expect(context?.backLabel).toBe("Volver a hogar");
        expect(context?.backLink).toBe(`/grupo/${GROUP_ID}`);
        expect(context?.action).toBeUndefined();
    });

    it("la apertura y las tarjetas calcan las medidas del diseño", async () => {
        const env = await openLists();
        const opening = must(byTestId(env.el, "shopping-opening"));
        for (const name of ["p-gutter-lg", "sm:p-gutter-xl", "sm:flex-row", "rounded-lg"]) {
            expect(opening.classList.contains(name), name).toBe(true);
        }
        expect(env.el.querySelector(".max-w-\\[69rem\\]")).not.toBeNull();
        const grid = must(env.el.querySelector("ul[aria-label='Listas del hogar']"));
        expect(grid.classList.contains("md:grid-cols-2")).toBe(true);
        const card = must(allByTestId(env.el, "list-card")[1]);
        for (const name of ["rounded-lg", "p-gutter-lg", "gap-gutter-md"]) {
            expect(card.classList.contains(name), name).toBe(true);
        }
        expect(card.querySelector("zx-progress-bar")?.classList.contains("h-2")).toBe(true);
        expect(card.querySelector(".border-t")?.textContent).toContain("chevron_right");
    });

    it("mientras el hogar carga se ve el esqueleto y no se pide ninguna lista", async () => {
        const env = await setup();
        expect(
            [...env.el.querySelectorAll("zx-shopping-skeleton")].map((node) => node.textContent.trim()),
        ).toHaveLength(2);
        expect(env.http.match((r) => r.url === LISTS_URL)).toHaveLength(0);
    });

    it("sin hogares muestra el vacío con enlace a /grupo/nuevo; con error el reintento llama a refresh", async () => {
        const env = await setup();
        await flushGroups(env, []);
        expect(text(env.el)).toContain("Aún no perteneces a ningún hogar");
        expect([...env.el.querySelectorAll("a")].some((a) => a.getAttribute("href") === "/grupo/nuevo")).toBe(true);
        resetBody();
        const broken = await setup();
        TestBed.tick();
        for (const request of broken.http.match((r) => r.url.endsWith("/grupohogares"))) {
            request.flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        }
        await settle(broken.fixture);
        must([...broken.el.querySelectorAll("button")].find((b) => text(b) === "Reintentar")).click();
        await settle(broken.fixture);
        expect(broken.http.match((r) => r.url.endsWith("/grupohogares")).length).toBeGreaterThan(0);
    });

    it("el esqueleto de la lista se ve mientras llega y el error repite solo su consulta", async () => {
        const held = await openLists(listPage(threeLists()), {}, { lists: "hold" });
        expect(held.el.querySelector("zx-shopping-skeleton[role='status']")).not.toBeNull();
        expect(held.el.querySelector("section[aria-busy='true']")).not.toBeNull();
        resetBody();
        const env = await openLists(listPage(threeLists()), {}, { lists: { fail: 503, code: "service_unavailable" } });
        expect(env.el.textContent).toContain("Reintentar");
        must([...env.el.querySelectorAll("button")].find((b) => text(b) === "Reintentar")).click();
        await settle(env.fixture);
        const again = env.http.match((r) => r.url === LISTS_URL);
        expect(again).toHaveLength(1);
        again[0]?.flush(listPage(threeLists()));
        await settle(env.fixture);
        expect(allByTestId(env.el, "list-card")).toHaveLength(3);
    });

    it("un 403 descarta el hogar", async () => {
        const env = await openLists(listPage([]), {}, { lists: { fail: 403, code: "forbidden" } });
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
        expect(text(env.el)).toContain("Aún no perteneces a ningún hogar");
    });

    it("cambiar de hogar pide con el grupo nuevo y descarta la respuesta tardía del anterior", async () => {
        const env = await setup();
        await flushGroups(env, [group(), group({ id: OTHER_GROUP_ID, name: "Zona norte" })]);
        const first = env.http.match((r) => r.url === LISTS_URL);
        expect(first).toHaveLength(1);
        TestBed.inject(ActiveGroup).select(OTHER_GROUP_ID);
        await settle(env.fixture);
        const second = env.http.match((r) => r.url === LISTS_URL);
        expect(params(must(second[0]))["grupo"]).toBe(OTHER_GROUP_ID);
        must(second[0]).flush(listPage([shoppingList({ name: "Del otro hogar" })]));
        await settle(env.fixture);
        must(first[0]).flush(listPage([shoppingList({ name: "Del primero" })]));
        await settle(env.fixture);
        expect(text(env.el)).toContain("Del otro hogar");
        expect(text(env.el)).not.toContain("Del primero");
    });
});

describe("ListsPage: tarjetas (R3)", () => {
    it("pide con los parámetros exactos y sin «estado» por omisión", async () => {
        const env = await openLists();
        expect(params(must(env.seen["lists"][0]))).toEqual({
            grupo: GROUP_ID,
            sortBy: "createdAt",
            order: "desc",
            limit: "20",
            page: "1",
        });
    });

    it("una tarjeta por lista con avance 0 de 0, 2 de 5 y 5 de 5", async () => {
        const env = await openLists();
        const cards = allByTestId(env.el, "list-card");
        expect(cards).toHaveLength(3);
        expect(cards.map((card) => text(card.querySelector("[data-testid='progress']")))).toEqual([
            "Sin productos aún",
            "2 de 5 comprados",
            "5 de 5 comprados",
        ]);
        const bars = cards.map((card) => card.querySelector("zx-progress-bar")?.getAttribute("aria-valuenow"));
        expect(bars).toEqual(["0", "40", "100"]);
        expect(env.el.querySelector("ul")?.tagName).toBe("UL");
        expect(cards.every((card) => card.tagName === "A")).toBe(true);
        expect(cards[1]?.getAttribute("href")).toBe(`/listas/${LIST_2_ID}`);
    });

    it("«Gastado» sale de centavos enteros y cero es «$0.00»", async () => {
        const env = await openLists();
        const spent = allByTestId(env.el, "spent").map((node) => text(node));
        expect(spent).toEqual(["Gastado $0.00", "Gastado $1,234.56", "Gastado $500.00"]);
    });

    it("cada estado va con texto e icono, no solo color", async () => {
        const env = await openLists(
            listPage([
                shoppingList({ id: LIST_ID }),
                shoppingList({ id: LIST_2_ID, status: "PURCHASED" }),
                shoppingList({ id: "55555555-5555-4555-8555-555555555555", status: "CANCELLED" }),
            ]),
        );
        const badges = allByTestId(env.el, "status");
        expect(badges.map((badge) => text(badge))).toEqual(["Abierta", "Comprada", "Cancelada"]);
        expect(badges.map((badge) => /bg-(?:primary|success|surface)-container/.exec(badge.className)?.[0])).toEqual([
            "bg-primary-container",
            "bg-success-container",
            "bg-surface-container",
        ]);
        expect(badges.every((badge) => badge.querySelector(".rounded-full") !== null)).toBe(true);
    });

    it("el creador se resuelve con el directorio y «Tú» para la sesión; sin correos", async () => {
        const env = await openLists();
        const created = allByTestId(env.el, "created").map((node) => text(node));
        expect(created[0]).toMatch(/^Creada por Tú · /);
        expect(created[2]).toMatch(/^Creada por Luis · /);
        expect(env.el.textContent).not.toContain("@");
    });

    it("el filtro de estado va a la URL y pide «estado»; «Todas» lo quita", async () => {
        const env = await openLists();
        const group = must(env.el.querySelector("[role='group'][aria-label='Filtrar listas por estado']"));
        const chips = [...group.querySelectorAll<HTMLElement>("button")];
        expect(chips.map((chip) => text(chip))).toEqual(["Todas", "Abiertas", "Compradas", "Canceladas"]);
        expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false"]);
        must(chips[1]).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/listas?estado=OPEN");
        const [request] = env.http.match((r) => r.url === LISTS_URL);
        expect(params(must(request))["estado"]).toBe("OPEN");
        request.flush(listPage([]));
        await settle(env.fixture);
        const pressed = [...env.el.querySelectorAll<HTMLElement>("[data-testid^='status-']")];
        expect(pressed.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["false", "true", "false", "false"]);
        must(pressed[0]).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/listas");
    });

    it("las flechas mueven el foco entre los filtros sin cambiar de estado", async () => {
        const env = await openLists();
        const chips = [...env.el.querySelectorAll<HTMLElement>("[data-testid^='status-']")];
        must(chips[0]).focus();
        must(chips[0]).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        expect(document.activeElement).toBe(chips[1]);
        must(chips[1]).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
        must(chips[0]).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
        expect(document.activeElement).toBe(chips[3]);
        expect(env.router.url).toBe("/listas");
    });

    it("la URL con parámetros inválidos se normaliza", async () => {
        const env = await openLists(listPage(threeLists()), {}, {}, "/listas?estado=zzz&pagina=0");
        await settle(env.fixture);
        expect(env.router.url).toBe("/listas");
    });

    it("paginación: la página sale de la URL y una fuera de rango se acota", async () => {
        const env = await openLists(
            listPage(threeLists(), { page: 2, total: 45, totalPages: 3 }),
            {},
            {},
            "/listas?pagina=2",
        );
        expect(params(must(env.seen["lists"][0]))["page"]).toBe("2");
        expect(env.el.querySelector("zx-pagination")).toBeNull();
        expect(text(byTestId(env.el, "pager-status"))).toBe("Página 2 de 3");
        must(byTestId(env.el, "pager-next")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/listas?pagina=3");
        resetBody();
        const far = await openLists(
            listPage(threeLists(), { page: 9, total: 45, totalPages: 3 }),
            {},
            {},
            "/listas?pagina=9",
        );
        await settle(far.fixture);
        expect(far.router.url).toBe("/listas?pagina=3");
    });

    it("vacío con permiso ofrece «Crear la primera»; sin permiso no", async () => {
        const writer = await openLists(listPage([]));
        expect(text(writer.el)).toContain("Este hogar aún no tiene listas.");
        expect(byTestId(writer.el, "create-first")).not.toBeNull();
        resetBody();
        const reader = await open("/listas", LIST_TABLE(listPage([])), { role: "READER" });
        expect(text(reader.el)).toContain("Este hogar aún no tiene listas.");
        expect(byTestId(reader.el, "create-first")).toBeNull();
    });

    it("vacío con filtro dice que ninguna coincide", async () => {
        const env = await openLists(listPage([]), {}, {}, "/listas?estado=CANCELLED");
        expect(text(env.el)).toContain("Ninguna lista coincide con este filtro.");
        expect(byTestId(env.el, "create-first")).toBeNull();
    });
});

describe("ListsPage: roles y frescura (R9, R12)", () => {
    it.each([
        ["MEMBER", ANA_ID, true],
        ["MEMBER", LUIS_ID, true],
        ["MEMBER", REA_ID, false],
        ["READER", ANA_ID, false],
    ] as const)("rol global %s con la sesión %s: «Nueva lista» visible = %s", async (role, me, visible) => {
        const env = await openLists(listPage(threeLists()), { role, me });
        expect(byTestId(env.el, "new-list") !== null).toBe(visible);
        expect(byTestId(env.el, "role-note") !== null).toBe(!visible);
        if (!visible) {
            expect(text(byTestId(env.el, "role-note"))).toBe(
                "Solo lectura: tu rol en este hogar no permite agregar ni marcar productos.",
            );
        }
    });

    it("el administrador del sistema que no es miembro del hogar no ve «Nueva lista» y la nota lo explica", async () => {
        const env = await openLists(listPage(threeLists()), {
            role: "SYSTEM_ADMIN",
            me: "ffffffff-ffff-4fff-8fff-ffffffffffff",
        });
        expect(byTestId(env.el, "new-list")).toBeNull();
        expect(text(byTestId(env.el, "role-note"))).toBe(
            "Solo lectura: tu rol en este hogar no permite agregar ni marcar productos.",
        );
    });

    it("el administrador del sistema espera su rol como los demás", async () => {
        const key = "members:dddddddd-dddd-4ddd-8ddd-dddddddd0001";
        const env = await openLists(listPage(threeLists()), { role: "SYSTEM_ADMIN" }, { [key]: "hold" });
        expect(byTestId(env.el, "new-list")).toBeNull();
        expect(text(byTestId(env.el, "role-note"))).toBe("Cargando tu rol…");
        resetBody();
        const failed = await openLists(listPage(threeLists()), { role: "SYSTEM_ADMIN" }, { [key]: { fail: 500 } });
        expect(byTestId(failed.el, "new-list")).toBeNull();
        expect(text(byTestId(failed.el, "role-note"))).toBe("No se pudo comprobar tu rol; actualiza para escribir.");
    });

    it("mientras el roster llega nadie escribe y la nota lo dice; si falla, también", async () => {
        const env = await openLists(
            listPage(threeLists()),
            {},
            { "members:dddddddd-dddd-4ddd-8ddd-dddddddd0001": "hold" },
        );
        expect(byTestId(env.el, "new-list")).toBeNull();
        expect(text(byTestId(env.el, "role-note"))).toBe("Cargando tu rol…");
        resetBody();
        const failed = await openLists(
            listPage(threeLists()),
            {},
            { "members:dddddddd-dddd-4ddd-8ddd-dddddddd0001": { fail: 500 } },
        );
        expect(byTestId(failed.el, "new-list")).toBeNull();
        expect(text(byTestId(failed.el, "role-note"))).toBe("No se pudo comprobar tu rol; actualiza para escribir.");
    });

    it("«Actualizar» repite la consulta conservando lo mostrado y fija la hora del cliente", async () => {
        const env = await openLists();
        const before = text(byTestId(env.el, "updated-at"));
        expect(before).toMatch(/^Actualizado a las \d{2}:\d{2}$/);
        env.clock.now = "2026-12-15T20:30:00Z";
        must(byTestId(env.el, "refresh")).click();
        await settle(env.fixture);
        expect(allByTestId(env.el, "list-card")).toHaveLength(3);
        expect(byTestId(env.el, "refresh")?.getAttribute("aria-busy")).toBe("true");
        const [request] = env.http.match((r) => r.url === LISTS_URL);
        request.flush(listPage([shoppingList({ name: "Nueva" })]));
        await settle(env.fixture);
        expect(allByTestId(env.el, "list-card")).toHaveLength(1);
        const after = text(byTestId(env.el, "updated-at"));
        expect(after).toMatch(/^Actualizado a las \d{2}:\d{2}$/);
        expect(after).not.toBe(before);
    });

    it("no guarda nada nuevo en localStorage ni se suscribe al tiempo real", async () => {
        const spy = vi.spyOn(Storage.prototype, "setItem");
        const env = await openLists();
        expect(spy).not.toHaveBeenCalled();
        expect(env.realtime.client.messages$.observed).toBe(false);
        spy.mockRestore();
    });

    it("al cambiar la persona de la sesión nada del usuario anterior sobrevive", async () => {
        const env = await openLists();
        expect(allByTestId(env.el, "list-card")).toHaveLength(3);
        env.auth.user.update((user) => ({ ...user, id: LUIS_ID }));
        await settle(env.fixture);
        expect(allByTestId(env.el, "list-card")).toHaveLength(0);
        expect(query(env.el, "zx-shopping-skeleton")).not.toBeNull();
    });

    it("el texto no contiene correos ni se piden usuarios", async () => {
        const env = await openLists();
        expect(env.el.textContent).not.toMatch(/\S+@\S+/);
        expect(env.methods.filter((line) => line.includes("/usuarios"))).toHaveLength(0);
    });
});
