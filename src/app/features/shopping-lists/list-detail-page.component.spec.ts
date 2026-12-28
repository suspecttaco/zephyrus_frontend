import { TestBed } from "@angular/core/testing";
import { ANA_ID, GROUP_ID, LUIS_ID, OTHER_GROUP_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { HeaderContext } from "@app/shared";
import { ITEM_2_ID, itemPage, LIST_ID, pendingItem, purchasedItem, shoppingList } from "./shopping-fixtures";
import {
    allByTestId,
    byTestId,
    DETAIL_TABLE,
    LISTS_URL,
    must,
    open,
    params,
    resetBody,
    settle,
    text,
    type Replies,
    type SetupOptions,
} from "./shopping-testing";

const header = (patch = {}) => shoppingList({ itemCount: 2, purchasedCount: 1, spentInCents: 4550, ...patch });
const twoItems = () => itemPage([pendingItem({ quantity: 2, estimatedPriceInCents: 3000 }), purchasedItem()]);
const openList = (
    list = header(),
    items = twoItems(),
    options: SetupOptions = {},
    replies: Replies = {},
    url = `/listas/${LIST_ID}`,
) => open(url, DETAIL_TABLE(list, items), options, replies);

afterEach(() => {
    resetBody();
});

describe("ListDetailPage: consultas y encabezado (R5)", () => {
    it("pide encabezado e ítems como dos bloques con los parámetros exactos", async () => {
        const env = await openList();
        expect(env.seen["header"]).toHaveLength(1);
        expect(params(must(env.seen["items"][0]))).toEqual({
            sortBy: "createdAt",
            order: "asc",
            limit: "50",
            page: "1",
        });
        expect(env.seen["header"][0].request.url).toBe(`${LISTS_URL}/${LIST_ID}`);
    });

    it("«ver» agrega «comprado» y la página sale de la URL", async () => {
        const pending = await openList(
            header(),
            itemPage([pendingItem()]),
            {},
            {},
            `/listas/${LIST_ID}?ver=pendientes`,
        );
        expect(params(must(pending.seen["items"][0]))["comprado"]).toBe("false");
        resetBody();
        const bought = await openList(
            header(),
            itemPage([purchasedItem()]),
            {},
            {},
            `/listas/${LIST_ID}?ver=comprados&pagina=2`,
        );
        expect(params(must(bought.seen["items"][0]))).toMatchObject({ comprado: "true", page: "2" });
    });

    it("muestra nombre en el único h1, estado, hogar, avance, barra y «Gastado»", async () => {
        const env = await openList();
        expect(env.el.querySelectorAll("h1")).toHaveLength(1);
        expect(text(env.el.querySelector("h1"))).toBe("Súper de la semana");
        expect(text(byTestId(env.el, "status"))).toBe("Abierta");
        expect(text(byTestId(env.el, "household"))).toBe("Hogar: Familia Gómez");
        expect(text(byTestId(env.el, "progress"))).toBe("1 de 2 comprados");
        expect(env.el.querySelector("zx-progress-bar")?.getAttribute("aria-valuenow")).toBe("50");
        expect(text(byTestId(env.el, "spent"))).toBe("Gastado $45.50");
        expect(text(byTestId(env.el, "back"))).toBe("Volver a las listas");
        expect(byTestId(env.el, "back")?.getAttribute("href")).toBe("/listas");
        expect(text(byTestId(env.el, "shopping-kicker"))).toBe("Hogar · Familia Gómez");
        expect(text(env.el.querySelector("section[aria-label='Resumen de la lista']"))).toContain(
            "Hogar: Familia Gómez",
        );
    });

    it("la apertura lleva la ayuda con la hora en una sola línea y «Actualizar» a la derecha", async () => {
        const env = await openList();
        const help = must(byTestId(env.el, "help"));
        expect(text(help)).toMatch(
            /^Otras personas pueden haber agregado productos; actualiza para verlos · Actualizado a las \d{2}:\d{2}$/,
        );
        expect(help.contains(byTestId(env.el, "updated-at"))).toBe(true);
        expect(env.el.querySelector(".max-w-\\[53rem\\]")).not.toBeNull();
        const opening = must(byTestId(env.el, "shopping-opening"));
        expect(opening.contains(byTestId(env.el, "refresh"))).toBe(true);
        expect(byTestId(env.el, "new-list")).toBeNull();
    });

    it("la cabecera móvil trae «Volver a las listas» hacia /listas", async () => {
        await openList();
        const context = TestBed.inject(HeaderContext).value();
        expect(context?.title).toBe("Lista");
        expect(context?.backLabel).toBe("Volver a las listas");
        expect(context?.backLink).toBe("/listas");
    });

    it("una lista sin productos dice «Sin productos aún»", async () => {
        const env = await openList(shoppingList(), itemPage([]));
        expect(text(byTestId(env.el, "progress"))).toBe("Sin productos aún");
        expect(env.el.querySelector("zx-progress-bar")?.getAttribute("aria-valuenow")).toBe("0");
    });

    it("un 403 en el encabezado muestra el texto de acceso y enlaza a /listas sin descartar el hogar", async () => {
        const env = await openList(header(), twoItems(), {}, { header: { fail: 403, code: "forbidden" } });
        expect(text(byTestId(env.el, "access-lost"))).toContain("No tienes acceso a esta lista.");
        const link = [...env.el.querySelectorAll("a")].find((a) => text(a) === "Ver listas");
        expect(link?.getAttribute("href")).toBe("/listas");
        expect(env.el.querySelector("zx-item-row")).toBeNull();
    });

    it("el error del encabezado y el de los ítems son independientes y cada «Reintentar» repite solo el suyo", async () => {
        const env = await openList(header(), twoItems(), {}, { items: { fail: 500 } });
        expect(byTestId(env.el, "items-error")).not.toBeNull();
        expect(text(env.el.querySelector("h1"))).toBe("Súper de la semana");
        must(byTestId(env.el, "items-error")?.querySelector("button")).click();
        await settle(env.fixture);
        expect(env.http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}`)).toHaveLength(0);
        const again = env.http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}/items`);
        expect(again).toHaveLength(1);
        again[0]?.flush(twoItems());
        await settle(env.fixture);
        expect(allByTestId(env.el, "item-row")).toHaveLength(2);
        resetBody();
        const broken = await openList(header(), twoItems(), {}, { header: { fail: 503, code: "service_unavailable" } });
        expect(byTestId(broken.el, "header-error")).not.toBeNull();
        expect(allByTestId(broken.el, "item-row")).toHaveLength(2);
    });

    it("el esqueleto se ve mientras llegan los bloques", async () => {
        const env = await openList(header(), twoItems(), {}, { header: "hold", items: "hold" });
        expect(env.el.querySelectorAll("zx-shopping-skeleton").length).toBeGreaterThanOrEqual(2);
        expect(env.el.querySelector("section[aria-busy='true']")).not.toBeNull();
    });

    it("una respuesta tardía de una lista anterior no pisa a la actual", async () => {
        const env = await openList();
        await env.router.navigateByUrl(`/listas/${LIST_ID}?ver=comprados`);
        await settle(env.fixture);
        const first = env.http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}/items`);
        expect(first.length).toBeGreaterThanOrEqual(1);
        await env.router.navigateByUrl(`/listas/${LIST_ID}?ver=pendientes`);
        await settle(env.fixture);
        const latest = env.http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}/items`);
        must(latest.at(-1)).flush(itemPage([pendingItem({ name: "Actual" })]));
        await settle(env.fixture);
        first.forEach((request) => {
            request.flush(itemPage([purchasedItem({ name: "Tardío" })]));
        });
        await settle(env.fixture);
        expect(text(env.el)).toContain("Actual");
        expect(text(env.el)).not.toContain("Tardío");
    });
});

describe("ListDetailPage: filas (R5)", () => {
    it("fila pendiente: cantidad, estimado y quién agregó; sin «× 1» cuando es 1", async () => {
        const env = await openList(
            header(),
            itemPage([
                pendingItem({ quantity: 2, estimatedPriceInCents: 3000 }),
                pendingItem({ id: ITEM_2_ID, name: "Sal" }),
            ]),
        );
        const rows = allByTestId(env.el, "item-row");
        expect(text(rows[0]?.querySelector("[data-testid='item-quantity']"))).toBe("× 2");
        expect(text(rows[0]?.querySelector("[data-testid='item-estimate']"))).toBe("Estimado $30.00");
        expect(text(rows[0]?.querySelector("[data-testid='item-added']"))).toBe("Agregó Tú");
        expect(rows[1]?.querySelector("[data-testid='item-quantity']")).toBeNull();
        expect(rows[1]?.querySelector("[data-testid='item-estimate']")).toBeNull();
        expect(env.el.querySelector("ul")?.tagName).toBe("UL");
    });

    it("fila comprada: tachada, con icono, comprador, fecha, precio y «Compra definitiva»", async () => {
        const env = await openList();
        const row = must(allByTestId(env.el, "item-row")[1]);
        expect(row.getAttribute("data-state")).toBe("PURCHASED");
        expect(row.querySelector("[data-testid='item-name']")?.classList.contains("line-through")).toBe(true);
        const purchased = must(byTestId(row, "item-purchased"));
        expect(purchased.classList.contains("text-success")).toBe(true);
        expect(purchased.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("check_circle");
        expect(text(purchased)).toMatch(/^Comprado por Luis · .+ · \$45\.50$/);
        expect(text(byTestId(row, "item-definitive"))).toBe("Compra definitiva");
        const check = must(row.querySelector<HTMLInputElement>("input[type='checkbox']"));
        expect(check.checked).toBe(true);
        expect(check.disabled).toBe(true);
        expect(check.getAttribute("aria-label")).toBe("Marcar comprado: Pan");
    });

    it("un ex miembro se muestra como «Miembro ·xxxx»", async () => {
        const env = await openList(
            header(),
            itemPage([pendingItem({ addedBy: "99999999-9999-4999-8999-999999999999" })]),
        );
        expect(text(byTestId(env.el, "item-added"))).toBe("Agregó Miembro ·9999");
    });

    it("cada casilla pendiente tiene nombre accesible con el producto", async () => {
        const env = await openList();
        const check = env.el.querySelector<HTMLInputElement>("[data-testid='item-row'][data-state='PENDING'] input");
        expect(check?.getAttribute("aria-label")).toBe("Marcar comprado: Leche");
        expect(check?.checked).toBe(false);
    });

    it("el filtro de ítems va a la URL", async () => {
        const env = await openList();
        const list = must(env.el.querySelector("[role='tablist'][aria-label='Filtrar productos']"));
        const options = [...list.querySelectorAll<HTMLElement>("[role='tab']")];
        expect(options.map((option) => text(option))).toEqual(["Todos", "Pendientes", "Comprados"]);
        expect(options.map((option) => option.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
        expect(options.map((option) => option.tabIndex)).toEqual([0, -1, -1]);
        must(options[1]).click();
        await settle(env.fixture);
        expect(env.router.url).toBe(`/listas/${LIST_ID}?ver=pendientes`);
        must(env.http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}/items`)[0]).flush(itemPage([]));
        await settle(env.fixture);
        expect(text(env.el)).toContain("No hay productos pendientes.");
        expect(must(env.el.querySelector("[role='tabpanel']")).getAttribute("aria-labelledby")).toBe(
            "items-tab-pendientes",
        );
    });

    it("las flechas, Inicio y Fin activan la pestaña y llevan el foco", async () => {
        const env = await openList();
        const tabs = () => [...env.el.querySelectorAll<HTMLElement>("[role='tab']")];
        must(tabs()[0]).focus();
        must(tabs()[0]).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        await settle(env.fixture);
        expect(env.router.url).toBe(`/listas/${LIST_ID}?ver=pendientes`);
        expect(document.activeElement).toBe(tabs()[1]);
        must(tabs()[1]).dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
        await settle(env.fixture);
        expect(env.router.url).toBe(`/listas/${LIST_ID}?ver=comprados`);
        expect(document.activeElement).toBe(tabs()[2]);
        must(tabs()[2]).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        await settle(env.fixture);
        expect(env.router.url).toBe(`/listas/${LIST_ID}`);
        expect(document.activeElement).toBe(tabs()[0]);
    });

    it("las filas calcan el diseño: pendiente en columna con botón de 40 px y comprada con fondo tenue", async () => {
        const env = await openList();
        const [pending, bought] = allByTestId(env.el, "item-row");
        for (const name of ["p-gutter-md", "sm:p-gutter-lg", "flex-col", "sm:flex-row", "sm:justify-between"]) {
            expect(must(pending).classList.contains(name), name).toBe(true);
        }
        expect(must(bought).classList.contains("bg-surface-container-low/60")).toBe(true);
        expect(must(pending).querySelector("[data-testid='item-buy']")?.classList.contains("md:min-h-10")).toBe(true);
        expect(must(bought).querySelector(".bg-primary.h-6.w-6")).not.toBeNull();
        expect(must(pending).querySelector(".h-6.w-6.border-2")).not.toBeNull();
        expect(must(pending).querySelector("[data-testid='item-check']")?.classList.contains("h-11")).toBe(true);
    });
    it.each([
        ["pendientes", "No hay productos pendientes."],
        ["comprados", "Aún no se compra nada."],
    ] as const)("vacío con el filtro %s", async (view, message) => {
        const env = await openList(header(), itemPage([]), {}, {}, `/listas/${LIST_ID}?ver=${view}`);
        expect(text(env.el)).toContain(message);
        expect(byTestId(env.el, "add-first")).toBeNull();
    });

    it("lista vacía: «Esta lista está vacía.» y «Agrega el primero» solo con permiso", async () => {
        const writer = await openList(shoppingList(), itemPage([]));
        expect(text(writer.el)).toContain("Esta lista está vacía.");
        expect(byTestId(writer.el, "add-first")).not.toBeNull();
        resetBody();
        const reader = await openList(shoppingList(), itemPage([]), { role: "READER" });
        expect(text(reader.el)).toContain("Esta lista está vacía.");
        expect(byTestId(reader.el, "add-first")).toBeNull();
    });

    it("pagina cuando hay más de 50 y acota una página fuera de rango", async () => {
        const env = await openList(header(), itemPage([pendingItem()], { total: 120, totalPages: 3 }));
        expect(env.el.querySelector("zx-pagination")).toBeNull();
        expect(text(byTestId(env.el, "pager-status"))).toBe("Página 1 de 3");
        must(byTestId(env.el, "pager-next")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe(`/listas/${LIST_ID}?pagina=2`);
        resetBody();
        const far = await openList(
            header(),
            itemPage([pendingItem()], { page: 9, total: 120, totalPages: 3 }),
            {},
            {},
            `/listas/${LIST_ID}?pagina=9`,
        );
        await settle(far.fixture);
        expect(far.router.url).toBe(`/listas/${LIST_ID}?pagina=3`);
    });

    it("la fecha y los nombres no traen correos", async () => {
        const env = await openList();
        expect(env.el.textContent).not.toMatch(/\S+@\S+/);
    });
});

describe("ListDetailPage: lista no abierta (R5)", () => {
    it.each(["PURCHASED", "CANCELLED"] as const)(
        "%s muestra el aviso y oculta formulario y acciones",
        async (status) => {
            const env = await openList(header({ status }), twoItems());
            expect(text(byTestId(env.el, "not-open-note"))).toBe(
                "Esta lista ya no está abierta; no admite productos nuevos ni compras.",
            );
            expect(byTestId(env.el, "item-form")).toBeNull();
            expect(byTestId(env.el, "item-buy")).toBeNull();
            const check = env.el.querySelector<HTMLInputElement>(
                "[data-testid='item-row'][data-state='PENDING'] input",
            );
            expect(check?.disabled).toBe(true);
        },
    );

    it("una lista de otro hogar propio usa su propio roster y no toca el hogar activo", async () => {
        const other = shoppingList({ groupId: OTHER_GROUP_ID, name: "De la zona norte" });
        const env = await open(
            `/listas/${LIST_ID}`,
            DETAIL_TABLE(other, itemPage([pendingItem()])),
            {},
            {},
            OTHER_GROUP_ID,
        );
        expect(text(env.el.querySelector("h1"))).toBe("De la zona norte");
        expect(byTestId(env.el, "item-form")).not.toBeNull();
        expect(text(byTestId(env.el, "household"))).toBe("Hogar");
    });
});

describe("ListDetailPage: roles y límites (R8, R9)", () => {
    it.each([
        ["MEMBER", ANA_ID, true],
        ["MEMBER", LUIS_ID, true],
        ["MEMBER", REA_ID, false],
        ["READER", ANA_ID, false],
        ["SYSTEM_ADMIN", ANA_ID, true],
        ["SYSTEM_ADMIN", REA_ID, false],
        ["SYSTEM_ADMIN", "ffffffff-ffff-4fff-8fff-ffffffffffff", false],
    ] as const)("rol global %s, sesión %s: formulario y acciones = %s", async (role, me, can) => {
        const env = await openList(header(), twoItems(), { role, me });
        expect(byTestId(env.el, "item-form") !== null).toBe(can);
        expect(byTestId(env.el, "item-buy") !== null).toBe(can);
        const check = env.el.querySelector<HTMLInputElement>("[data-testid='item-row'][data-state='PENDING'] input");
        expect(check?.disabled).toBe(!can);
        expect(byTestId(env.el, "role-note") !== null).toBe(!can);
    });

    it.each(["MEMBER", "SYSTEM_ADMIN"] as const)("mientras el roster no llega, %s no ve acciones", async (role) => {
        const env = await openList(header(), twoItems(), { role }, { [`members:${GROUP_ID}`]: "hold" });
        expect(byTestId(env.el, "item-form")).toBeNull();
        expect(text(byTestId(env.el, "role-note"))).toBe("Cargando tu rol…");
        resetBody();
        const failed = await openList(header(), twoItems(), { role }, { [`members:${GROUP_ID}`]: { fail: 500 } });
        expect(byTestId(failed.el, "item-form")).toBeNull();
        expect(text(byTestId(failed.el, "role-note"))).toBe("No se pudo comprobar tu rol; actualiza para escribir.");
    });

    it("la nota fija de límites está presente y no hay controles de edición, baja, cierre ni desmarcado", async () => {
        for (const options of [{}, { role: "READER" as const }]) {
            const env = await openList(header(), twoItems(), options);
            expect(text(byTestId(env.el, "limits-note"))).toBe(
                "Las listas y los productos no se editan ni se eliminan, y una compra no se deshace.",
            );
            const labels = [...env.el.querySelectorAll("button, a, [role='button']")].map((node) => text(node));
            for (const forbidden of [/Editar/, /Eliminar/, /Cerrar/, /Cancelar lista/, /Desmarcar/]) {
                expect(labels.some((label) => forbidden.test(label))).toBe(false);
            }
            expect(env.methods.filter((line) => /^(PATCH|DELETE|PUT) /.test(line))).toHaveLength(0);
            resetBody();
        }
    });

    it("no se piden usuarios ni se escribe en localStorage", async () => {
        const spy = vi.spyOn(Storage.prototype, "setItem");
        const env = await openList();
        expect(env.methods.filter((line) => line.includes("/usuarios"))).toHaveLength(0);
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });
});

describe("ListDetailPage: «Actualizar» (R12)", () => {
    it("repite las dos consultas conservando lo mostrado y recarga solo lo visible", async () => {
        const env = await openList();
        must(byTestId(env.el, "refresh")).click();
        await settle(env.fixture);
        expect(allByTestId(env.el, "item-row")).toHaveLength(2);
        const requests = env.http.match((r) => r.url.startsWith(`${LISTS_URL}/${LIST_ID}`));
        expect(requests.map((request) => request.request.url).sort()).toEqual([
            `${LISTS_URL}/${LIST_ID}`,
            `${LISTS_URL}/${LIST_ID}/items`,
        ]);
        requests.forEach((request) => {
            request.flush(
                request.request.url.endsWith("/items") ? itemPage([pendingItem({ name: "Nuevo" })]) : header(),
            );
        });
        await settle(env.fixture);
        expect(allByTestId(env.el, "item-row")).toHaveLength(1);
        expect(text(byTestId(env.el, "updated-at"))).toMatch(/^Actualizado a las \d{2}:\d{2}$/);
    });

    it("no se suscribe al tiempo real", async () => {
        const env = await openList();
        expect(env.realtime.client.messages$.observed).toBe(false);
    });
});
