import { TestBed } from "@angular/core/testing";
import { ShoppingMutations } from "./shopping-mutations.service";
import { ITEM_2_ID, ITEM_ID, itemPage, LIST_ID, pendingItem, purchasedItem, shoppingList } from "./shopping-fixtures";
import {
    allByTestId,
    answer,
    byTestId,
    DETAIL_TABLE,
    flushGroups,
    rosterTable,
    setup,
    failure,
    fillIn,
    LISTS_URL,
    must,
    open,
    resetBody,
    settle,
    text,
    toastMessages,
    type Env,
    type Replies,
} from "./shopping-testing";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const ITEMS_URL = `${LISTS_URL}/${LIST_ID}/items`;
const BUY_URL = `${ITEMS_URL}/${ITEM_ID}/comprar`;

const openList = (
    items = itemPage([pendingItem({ quantity: 2, estimatedPriceInCents: 3000 })]),
    replies: Replies = {},
) => open(`/listas/${LIST_ID}`, DETAIL_TABLE(shoppingList({ itemCount: items.data.length }), items), {}, replies);

const posts = (env: Pick<Env, "http">, url: string) => env.http.match((r) => r.url === url && r.method === "POST");

async function submitItem(env: Env, name: string, estimate = ""): Promise<void> {
    const form = must(byTestId(env.el, "item-form"));
    fillIn(form, "Producto", name, env.fixture);
    if (estimate !== "") {
        fillIn(form, "Precio estimado", estimate, env.fixture);
    }
    must(byTestId(env.el, "item-submit")).click();
    await settle(env.fixture);
}

async function openBuyDialog(env: Env): Promise<HTMLElement> {
    must(env.el.querySelector<HTMLInputElement>("[data-testid='item-check']")).click();
    await settle(env.fixture);
    return must(document.querySelector<HTMLElement>("zx-purchase-dialog"));
}

async function submitPrice(env: Env, dialog: HTMLElement, price: string): Promise<void> {
    fillIn(dialog, "Total pagado", price, env.fixture);
    must(byTestId(dialog, "purchase-submit")).click();
    await settle(env.fixture);
}

afterEach(() => {
    resetBody();
});

describe("ItemForm: alta de ítem (R4)", () => {
    it("manda el cuerpo exacto con estimado en centavos enteros (45.90 → 4590)", async () => {
        const env = await openList();
        await submitItem(env, "  Leche ", "45.90");
        const [request] = posts(env, ITEMS_URL);
        expect(request.request.body).toEqual({ name: "Leche", quantity: 1, estimatedPriceInCents: 4590 });
    });

    it("sin estimado el cuerpo no trae la clave", async () => {
        const env = await openList();
        await submitItem(env, "Pan");
        const [request] = posts(env, ITEMS_URL);
        expect(request.request.body).toEqual({ name: "Pan", quantity: 1 });
        expect(Object.keys(request.request.body as object)).not.toContain("estimatedPriceInCents");
    });

    it("la cantidad sale del selector numérico", async () => {
        const env = await openList();
        const form = must(byTestId(env.el, "item-form"));
        fillIn(form, "Producto", "Huevos", env.fixture);
        must(form.querySelector<HTMLButtonElement>("button[aria-label='Aumentar cantidad']")).click();
        must(form.querySelector<HTMLButtonElement>("button[aria-label='Aumentar cantidad']")).click();
        env.fixture.detectChanges();
        must(byTestId(env.el, "item-submit")).click();
        await settle(env.fixture);
        expect(posts(env, ITEMS_URL)[0]?.request.body).toMatchObject({ name: "Huevos", quantity: 3 });
    });

    it("nombre vacío, solo espacios o de 121 caracteres no envía; 120 sí", async () => {
        const env = await openList();
        for (const name of ["", "   "]) {
            await submitItem(env, name);
            expect(text(byTestId(env.el, "item-form"))).toContain("Escribe un nombre.");
        }
        await submitItem(env, "x".repeat(121));
        expect(text(byTestId(env.el, "item-form"))).toContain("El nombre puede tener hasta 120 caracteres.");
        expect(posts(env, ITEMS_URL)).toHaveLength(0);
        await submitItem(env, "x".repeat(120));
        expect(posts(env, ITEMS_URL)).toHaveLength(1);
    });

    it.each(["0", "0.00", "-5", "abc"])("estimado %j se rechaza sin petición", async (estimate) => {
        const env = await openList();
        await submitItem(env, "Leche", estimate);
        expect(text(byTestId(env.el, "item-form"))).toContain("mayor a $0.00");
        expect(posts(env, ITEMS_URL)).toHaveLength(0);
    });

    it("doble toque síncrono envía un solo POST", async () => {
        const env = await openList();
        const form = must(byTestId(env.el, "item-form"));
        fillIn(form, "Producto", "Leche", env.fixture);
        const submit = must(byTestId(env.el, "item-submit"));
        submit.click();
        submit.click();
        await settle(env.fixture);
        expect(posts(env, ITEMS_URL)).toHaveLength(1);
    });

    it("tras el 201 añade el ítem al final, vacía el formulario, devuelve el foco, avisa y recarga el encabezado", async () => {
        const env = await openList();
        await submitItem(env, "Pan");
        posts(env, ITEMS_URL)[0]?.flush(pendingItem({ id: ITEM_2_ID, name: "Pan" }), {
            status: 201,
            statusText: "Created",
        });
        await settle(env.fixture);
        const names = allByTestId(env.el, "item-name").map((node) => text(node));
        expect(names).toEqual(["Leche", "Pan"]);
        expect(text(byTestId(env.el, "item-added-note"))).toBe("Producto agregado.");
        const input = must(byTestId(env.el, "item-form")?.querySelector<HTMLInputElement>("input"));
        expect(input.value).toBe("");
        expect(document.activeElement).toBe(input);
        expect(env.http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}` && r.method === "GET")).toHaveLength(1);
    });

    it("una lista recién creada se abre con el formulario de producto enfocado", async () => {
        const env = await setup({ url: "/grupo" });
        TestBed.inject(ShoppingMutations).markCreated(LIST_ID);
        await env.harness.navigateByUrl(`/listas/${LIST_ID}`);
        await flushGroups(env);
        const table = { ...rosterTable(), ...DETAIL_TABLE(shoppingList(), itemPage([])) };
        await answer(env, table);
        await answer(env, table);
        const input = must(byTestId(env.el, "item-form")?.querySelector<HTMLInputElement>("input"));
        expect(document.activeElement).toBe(input);
        expect(TestBed.inject(ShoppingMutations).createdListId()).toBeNull();
    });

    it("el estado de lista cerrada no muestra el formulario ni admite lector", async () => {
        const env = await open(
            `/listas/${LIST_ID}`,
            DETAIL_TABLE(shoppingList({ status: "CANCELLED" }), itemPage([pendingItem()])),
        );
        expect(byTestId(env.el, "item-form")).toBeNull();
    });

    it("un 400 por campo se ve sobre su campo", async () => {
        const env = await openList();
        await submitItem(env, "Leche", "10");
        const { body, init } = failure(400, "invalid_request", [
            { field: "quantity", message: "Must be at most 9999 value." },
            { field: "name", message: "Must be at most 120 characters." },
        ]);
        posts(env, ITEMS_URL)[0]?.flush(body, init);
        await settle(env.fixture);
        const form = must(byTestId(env.el, "item-form"));
        expect(text(form.querySelector("zx-numeric-stepper"))).toContain("La cantidad debe ser un entero de 1 a 9999.");
        expect(text(form.querySelector("#item-name-error"))).toContain("120 caracteres");
        expect(form.querySelector("#item-name")?.getAttribute("aria-invalid")).toBe("true");
    });

    it("409 dice que la lista ya no está abierta y recarga el encabezado", async () => {
        const env = await openList();
        await submitItem(env, "Leche");
        const { body, init } = failure(409, "conflict");
        posts(env, ITEMS_URL)[0]?.flush(body, init);
        await settle(env.fixture);
        expect(text(byTestId(env.el, "item-error"))).toBe("Esta lista ya no está abierta.");
        expect(env.http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}` && r.method === "GET")).toHaveLength(1);
    });

    it("403 dice que no hay permiso y recarga el encabezado", async () => {
        const env = await openList();
        await submitItem(env, "Leche");
        const { body, init } = failure(403, "forbidden");
        posts(env, ITEMS_URL)[0]?.flush(body, init);
        await settle(env.fixture);
        expect(text(byTestId(env.el, "item-error"))).toBe("No tienes permiso para agregar productos.");
        expect(env.http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}` && r.method === "GET")).toHaveLength(1);
    });

    it("404 dice que la lista ya no existe y vuelve a /listas", async () => {
        const env = await openList();
        await submitItem(env, "Leche");
        const { body, init } = failure(404, "not_found");
        posts(env, ITEMS_URL)[0]?.flush(body, init);
        await settle(env.fixture);
        expect(env.router.url).toBe("/listas");
        expect(toastMessages()).toContain("La lista ya no existe.");
    });

    it.each([
        [429, "too_many_requests"],
        [500, "internal_server_error"],
        [503, "service_unavailable"],
    ] as const)("%s no se confirma: frase, recarga de ítems y ningún reintento", async (status, code) => {
        const env = await openList();
        await submitItem(env, "Leche");
        const { body, init } = failure(status, code);
        posts(env, ITEMS_URL)[0]?.flush(body, init);
        await settle(env.fixture);
        expect(text(byTestId(env.el, "item-error"))).toBe("No se pudo confirmar si se agregó. Revisa la lista.");
        expect(posts(env, ITEMS_URL)).toHaveLength(0);
        expect(env.http.match((r) => r.url === ITEMS_URL && r.method === "GET")).toHaveLength(1);
    });

    it("un error de red tampoco reintenta", async () => {
        const env = await openList();
        await submitItem(env, "Leche");
        posts(env, ITEMS_URL)[0]?.error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(text(byTestId(env.el, "item-error"))).toContain("No se pudo confirmar");
        expect(posts(env, ITEMS_URL)).toHaveLength(0);
    });
});

describe("PurchaseDialog: compra de ítem (R6)", () => {
    it("la casilla abre el diálogo sin marcarse; muestra estimado como pista, ayuda y avisos", async () => {
        const env = await openList();
        const check = must(env.el.querySelector<HTMLInputElement>("[data-testid='item-check']"));
        const dialog = await openBuyDialog(env);
        expect(check.checked).toBe(false);
        expect(text(dialog.querySelector("h2"))).toBe("Registrar compra de Leche");
        expect(text(byTestId(dialog, "estimate-hint"))).toBe("Estimado: $30.00");
        expect(text(dialog)).toContain("El total por el producto completo (2 unidades), no por pieza.");
        expect(dialog.querySelector<HTMLInputElement>("zx-money-field input")?.value).toBe("");
        expect(text(byTestId(dialog, "definitive-note"))).toBe(
            "La compra es definitiva: no se puede deshacer ni editar.",
        );
        expect(text(byTestId(dialog, "no-expense-note"))).toContain(
            "Esto solo anota lo que se gastó; para repartirlo, registra el gasto en Gastos del grupo.",
        );
        expect(dialog.querySelector("a")?.getAttribute("href")).toBe("/gastos-grupo");
        expect(document.activeElement?.closest("zx-money-field")).not.toBeNull();
    });

    it("el botón «Marcar comprado» abre el mismo diálogo", async () => {
        const env = await openList();
        must(byTestId(env.el, "item-buy")).click();
        await settle(env.fixture);
        expect(document.querySelector("zx-purchase-dialog")).not.toBeNull();
    });

    it("sin estimado no hay pista", async () => {
        const env = await openList(itemPage([pendingItem()]));
        const dialog = await openBuyDialog(env);
        expect(byTestId(dialog, "estimate-hint")).toBeNull();
    });

    it.each([
        ["1650.00", 165000],
        ["0.01", 1],
    ] as const)("manda { priceInCents } entero: %s → %s", async (price, cents) => {
        const env = await openList();
        const dialog = await openBuyDialog(env);
        await submitPrice(env, dialog, price);
        const [request] = posts(env, BUY_URL);
        expect(request.request.body).toEqual({ priceInCents: cents });
    });

    it.each(["", "0", "-1", "abc"])("el precio %j se rechaza en el campo sin petición", async (price) => {
        const env = await openList();
        const dialog = await openBuyDialog(env);
        await submitPrice(env, dialog, price);
        expect(text(dialog.querySelector("zx-money-field"))).toContain("Escribe el total pagado, mayor a $0.00.");
        expect(posts(env, BUY_URL)).toHaveLength(0);
    });

    it("doble toque síncrono envía un solo POST, también con el diálogo reabierto", async () => {
        const env = await openList();
        const dialog = await openBuyDialog(env);
        fillIn(dialog, "Total pagado", "10", env.fixture);
        const submit = must(byTestId(dialog, "purchase-submit"));
        submit.click();
        submit.click();
        await settle(env.fixture);
        expect(env.methods.filter((line) => line.startsWith("POST") && line.endsWith("/comprar"))).toHaveLength(1);
        must(env.el.querySelector<HTMLButtonElement>("[data-testid='item-buy']")).click();
        await settle(env.fixture);
        expect(document.querySelectorAll("zx-purchase-dialog")).toHaveLength(1);
        expect(env.methods.filter((line) => line.startsWith("POST") && line.endsWith("/comprar"))).toHaveLength(1);
    });

    it("tras el 200 reemplaza la fila, recarga el encabezado, anuncia y devuelve el foco a la fila", async () => {
        const env = await openList();
        const dialog = await openBuyDialog(env);
        await submitPrice(env, dialog, "1650.00");
        posts(env, BUY_URL)[0]?.flush(purchasedItem({ id: ITEM_ID, name: "Leche", purchasedPriceInCents: 165000 }));
        await sleep(300);
        await settle(env.fixture);
        await sleep(10);
        const row = must(allByTestId(env.el, "item-row")[0]);
        expect(row.getAttribute("data-state")).toBe("PURCHASED");
        expect(text(byTestId(row, "item-purchased"))).toContain("$1,650.00");
        expect(text(byTestId(env.el, "purchase-announce"))).toBe("Compra registrada: Leche, $1,650.00.");
        expect(document.activeElement?.id).toBe(`item-${ITEM_ID}`);
        expect(env.http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}` && r.method === "GET")).toHaveLength(1);
        expect(document.querySelector("zx-purchase-dialog")).toBeNull();
        expect(must(row.querySelector<HTMLInputElement>("input")).disabled).toBe(true);
    });

    it("«Cancelar» y Escape no mandan nada y devuelven el foco al origen", async () => {
        const env = await openList();
        const origin = must(env.el.querySelector<HTMLInputElement>("[data-testid='item-check']"));
        origin.focus();
        let dialog = await openBuyDialog(env);
        must(byTestId(dialog, "purchase-cancel")).click();
        await sleep(300);
        await settle(env.fixture);
        expect(document.querySelector("zx-purchase-dialog")).toBeNull();
        expect(document.activeElement).toBe(origin);
        dialog = await openBuyDialog(env);
        dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await sleep(300);
        await settle(env.fixture);
        expect(document.querySelector("zx-purchase-dialog")).toBeNull();
        expect(posts(env, BUY_URL)).toHaveLength(0);
    });

    it("un 400 por «priceInCents» se ve en el campo", async () => {
        const env = await openList();
        const dialog = await openBuyDialog(env);
        await submitPrice(env, dialog, "5");
        const { body, init } = failure(400, "invalid_request", [
            { field: "priceInCents", message: "Must be at least 1 value." },
        ]);
        posts(env, BUY_URL)[0]?.flush(body, init);
        await settle(env.fixture);
        expect(text(dialog.querySelector("zx-money-field"))).toContain("Escribe el total pagado");
        expect(document.querySelector("zx-purchase-dialog")).not.toBeNull();
    });

    it("409 dice la frase única, cierra y recarga ítems y encabezado", async () => {
        const env = await openList();
        const dialog = await openBuyDialog(env);
        await submitPrice(env, dialog, "5");
        const { body, init } = failure(409, "conflict");
        posts(env, BUY_URL)[0]?.flush(body, init);
        await sleep(300);
        await settle(env.fixture);
        expect(text(byTestId(env.el, "notice"))).toBe("Ese producto ya estaba comprado o la lista ya no está abierta.");
        expect(document.querySelector("zx-purchase-dialog")).toBeNull();
        expect(env.http.match((r) => r.url === ITEMS_URL && r.method === "GET")).toHaveLength(1);
        expect(env.http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}` && r.method === "GET")).toHaveLength(1);
    });

    it("404 dice que el producto ya no está y recarga", async () => {
        const env = await openList();
        const dialog = await openBuyDialog(env);
        await submitPrice(env, dialog, "5");
        const { body, init } = failure(404, "not_found");
        posts(env, BUY_URL)[0]?.flush(body, init);
        await sleep(300);
        await settle(env.fixture);
        expect(text(byTestId(env.el, "notice"))).toBe("Ese producto ya no está en la lista.");
        expect(env.http.match((r) => r.url === ITEMS_URL && r.method === "GET")).toHaveLength(1);
    });

    it("403 se queda en el diálogo con su frase", async () => {
        const env = await openList();
        const dialog = await openBuyDialog(env);
        await submitPrice(env, dialog, "5");
        const { body, init } = failure(403, "forbidden");
        posts(env, BUY_URL)[0]?.flush(body, init);
        await settle(env.fixture);
        expect(text(byTestId(dialog, "purchase-error"))).toBe("No tienes permiso para marcar compras.");
    });

    it.each([
        [429, "too_many_requests"],
        [500, "internal_server_error"],
        [503, "service_unavailable"],
    ] as const)("%s no se confirma: frase, recarga de ítems y ningún reintento", async (status, code) => {
        const env = await openList();
        const dialog = await openBuyDialog(env);
        await submitPrice(env, dialog, "5");
        const { body, init } = failure(status, code);
        posts(env, BUY_URL)[0]?.flush(body, init);
        await sleep(300);
        await settle(env.fixture);
        expect(text(byTestId(env.el, "notice"))).toBe(
            "No se pudo confirmar la compra. Revisa la lista antes de intentar de nuevo.",
        );
        expect(posts(env, BUY_URL)).toHaveLength(0);
        expect(env.http.match((r) => r.url === ITEMS_URL && r.method === "GET")).toHaveLength(1);
    });

    it("si tras el fallo la recarga muestra el ítem comprado, el aviso pasa a «La compra sí se registró.»", async () => {
        const env = await openList();
        const dialog = await openBuyDialog(env);
        await submitPrice(env, dialog, "5");
        const { body, init } = failure(500, "internal_server_error");
        posts(env, BUY_URL)[0]?.flush(body, init);
        await sleep(300);
        await settle(env.fixture);
        const [reload] = env.http.match((r) => r.url === ITEMS_URL && r.method === "GET");
        reload.flush(itemPage([purchasedItem({ id: ITEM_ID, name: "Leche" })]));
        env.http
            .match((r) => r.url === `${LISTS_URL}/${LIST_ID}` && r.method === "GET")
            .forEach((r) => {
                r.flush(shoppingList({ itemCount: 1, purchasedCount: 1 }));
            });
        await settle(env.fixture);
        expect(text(byTestId(env.el, "notice"))).toBe("La compra sí se registró.");
    });

    it("con lector la casilla está deshabilitada y no abre nada", async () => {
        const env = await open(`/listas/${LIST_ID}`, DETAIL_TABLE(shoppingList(), itemPage([pendingItem()])), {
            role: "READER",
        });
        const check = must(env.el.querySelector<HTMLInputElement>("[data-testid='item-check']"));
        expect(check.disabled).toBe(true);
        check.click();
        await settle(env.fixture);
        expect(document.querySelector("zx-purchase-dialog")).toBeNull();
    });

    it("recorrer los flujos nunca emite PATCH, PUT ni DELETE ni Idempotency-Key", async () => {
        const env = await openList();
        await submitItem(env, "Leche");
        posts(env, ITEMS_URL)[0]?.flush(pendingItem({ id: ITEM_2_ID, name: "Leche" }), {
            status: 201,
            statusText: "Created",
        });
        await settle(env.fixture);
        expect(env.methods.filter((line) => /^(PATCH|PUT|DELETE) /.test(line))).toHaveLength(0);
        expect(env.headers.map((name) => name.toLowerCase())).not.toContain("idempotency-key");
    });
});

describe("agregar producto: topes (F66)", () => {
    it("el tope no marca la lista como cerrada ni recarga el encabezado", async () => {
        const env = await openList();
        await submitItem(env, "Leche");
        const { body, init } = failure(409, "limit_reached", [
            { field: "limit", message: "x", resource: "shopping_list_items", limit: 200 },
        ] as never);
        posts(env, ITEMS_URL)[0]?.flush(body, init);
        await settle(env.fixture);
        expect(text(byTestId(env.el, "item-error"))).toContain("Esta lista llegó al máximo de 200 productos.");
        expect(env.http.match((r) => r.url === `${LISTS_URL}/${LIST_ID}` && r.method === "GET")).toHaveLength(0);
    });
});
