import { realCategories } from "@app/testing/categories-stub";
import { category, categoryList, ownCategoryId, personalCategories } from "@app/core/categories/categories-testing";
import { TestBed } from "@angular/core/testing";
import { formatMoney, ToastService, centsToInput } from "@app/shared";
import { purchase } from "../installments/installment-fixtures";
import { globalMovement, globalPage, movement } from "../movements/movement-fixtures";
import {
    accounts,
    CARD_ID,
    CASH_ID,
    contactPage,
    contacts,
    debt,
    DEBT_ACTIVE,
    DEBIT_ID,
    LUIS_ID,
    onlyCardAccounts,
    SOFIA_ID,
    PURCHASE_ID,
} from "./people-fixtures";
import {
    allById,
    button,
    byId,
    choose,
    fill,
    openDialog,
    pick,
    resetBody,
    serve,
    text,
    toastMessages,
    valueOf,
    type Logged,
    type Router_,
} from "./people-testing";
import { PersonalDebtFormDialogComponent } from "./personal-debt-form-dialog.component";

afterEach(resetBody);

const open = (
    query = "",
    options: Parameters<typeof openDialog>[2] = {},
    route?: Router_,
    world?: Parameters<typeof openDialog>[4],
) => openDialog(PersonalDebtFormDialogComponent, Object.fromEntries(new URLSearchParams(query)), options, route, world);

const MOVEMENT = "d4000000-0000-4000-8000-0000000000aa";
const CREATED = debt({ id: "c3000000-0000-4000-8000-0000000000bb" });

const posts = (seen: Logged[]) => seen.filter((item) => item.method === "POST");

function creating(reply: ReturnType<Router_> = { body: CREATED, status: 201 }): Router_ {
    return (request) =>
        request.request.method === "POST" && request.request.url.endsWith("/deudas-personales")
            ? reply
            : sources(request);
}

const sources: Router_ = (request) => {
    const url = request.request.url;
    if (url.endsWith(`/cuentas/${DEBIT_ID}/movimientos/${MOVEMENT}`)) {
        return {
            body: movement({
                id: MOVEMENT,
                accountId: DEBIT_ID,
                description: "Cena en el centro",
                amountInCents: 90_000,
            }),
        };
    }
    if (url.endsWith(`/compras-plazos/${PURCHASE_ID}`)) {
        return { body: purchase({ id: PURCHASE_ID, accountId: CARD_ID }) };
    }
    if (url.endsWith("/movimientos")) {
        return {
            body: globalPage([
                globalMovement({ id: MOVEMENT, accountId: DEBIT_ID, description: "Cena en el centro" }),
                globalMovement({
                    id: "d4000000-0000-4000-8000-0000000000ab",
                    description: "Préstamo a Luis",
                    cashLoan: { debtId: DEBT_ACTIVE },
                }),
            ]),
        };
    }
    if (url.endsWith("/compras-plazos")) {
        return {
            body: {
                data: [purchase({ id: PURCHASE_ID, accountId: CARD_ID })],
                page: 1,
                limit: 20,
                total: 1,
                totalPages: 1,
            },
        };
    }
    return undefined;
};

function fillExpense(env: Awaited<ReturnType<typeof open>>) {
    choose(env, "Contacto", SOFIA_ID);
    fill(env, "Concepto", "Cena de cumpleaños");
    fill(env, "Monto de la deuda", "500");
    pick(env, "Nómina BBVA");
}

describe("diálogo de deuda personal: carga", () => {
    it("pide las personas activas y las cuentas, nada de grupos, y ofrece agregar una persona", async () => {
        const env = await open("", {}, sources);
        expect(env.seen.map((item) => `${item.method} ${item.path}`).sort()).toEqual([
            "GET /contactos",
            "GET /cuentas",
        ]);
        const people = env.seen.find((item) => item.path === "/contactos");
        expect(people?.params["estado"]).toBe("ACTIVE");
        expect(people?.params["limit"]).toBe("100");
        const link = byId(env, "add-person-link");
        expect(link?.getAttribute("href")).toBe("/(modal:contacto/nuevo;volver=deuda)");
        expect(env.urls.some((url) => /grupo|miembro/.test(url))).toBe(false);
        expect(text(env.el.querySelector("h2"))).toBe("Registrar deuda");
    });

    it("sin cuenta de débito ni efectivo avisa, ofrece agregar una y bloquea el envío", async () => {
        const env = await open("", {}, sources, { accounts: onlyCardAccounts() });
        expect(byId(env, "no-collection-account")).not.toBeNull();
        expect(byId(env, "add-account")?.getAttribute("href")).toBe("/(modal:cuenta/nueva)");
        expect(byId(env, "submit")?.getAttribute("aria-disabled")).toBe("true");
        byId(env, "submit")?.click();
        const seen = await serve(env, sources);
        expect(posts(seen)).toHaveLength(0);
    });

    it("un error al cargar ofrece reintentar", async () => {
        let first = true;
        const env = await open("", {}, (request) => {
            if (first && request.request.url.endsWith("/cuentas")) {
                first = false;
                return { fail: 500 };
            }
            return sources(request);
        });
        expect(text(env.el)).toContain("No pudimos cargar los datos del formulario.");
        button(env, "Reintentar").click();
        await serve(env, sources);
        expect(env.el.querySelector("form")).not.toBeNull();
    });

    it("el selector de origen es un radiogroup de cuatro tarjetas con teclado", async () => {
        const env = await open("", {}, sources);
        const cards = [...env.el.querySelectorAll<HTMLElement>('[role="radiogroup"] [data-testid^="origin-"]')];
        expect(cards.map((card) => card.getAttribute("data-testid"))).toEqual([
            "origin-gasto",
            "origin-movimiento",
            "origin-compra",
            "origin-prestamo",
        ]);
        expect(cards[0]?.getAttribute("aria-checked")).toBe("true");
        cards[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        env.fixture.detectChanges();
        expect(byId(env, "origin-movimiento")?.getAttribute("aria-checked")).toBe("true");
    });
});

describe("diálogo de deuda personal: gasto nuevo", () => {
    it("envía el cuerpo exacto con clave de idempotencia, avisa y navega al detalle", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        expect(valueOf(env, "Monto del gasto")).toBe("500");
        expect(valueOf(env, "Descripción del gasto")).toBe("Cena de cumpleaños");
        expect(text(byId(env, "origin-note"))).toContain(
            `Se registrará un egreso de ${formatMoney(50_000)} en Nómina BBVA.`,
        );
        byId(env, "submit")?.click();
        const seen = await serve(env, creating());
        const sent = posts(seen);
        expect(sent).toHaveLength(1);
        expect(sent[0]?.path).toBe("/deudas-personales");
        expect(sent[0]?.body).toEqual({
            contactId: SOFIA_ID,
            concept: "Cena de cumpleaños",
            amountInCents: 50_000,
            source: {
                type: "NEW_EXPENSE",
                accountId: DEBIT_ID,
                spentInCents: 50_000,
                description: "Cena de cumpleaños",
            },
        });
        expect(sent[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
        expect(toastMessages()).toContain("Deuda registrada.");
        expect(TestBed.inject(ToastService).toasts()[0]?.action).toEqual({
            label: "Ver deuda",
            link: ["/contactos/deudas", CREATED.id],
        });
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({ type: "personal-debt-saved", id: CREATED.id });
    });

    it("una deuda mayor al gasto no envía nada y señala el monto del gasto", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        fill(env, "Monto del gasto", "300");
        byId(env, "submit")?.click();
        const seen = await serve(env, creating());
        expect(posts(seen)).toHaveLength(0);
        expect(text(env.el)).toContain("La deuda no puede superar el monto del gasto.");
    });

    it("campos vacíos muestran cada error y no envían", async () => {
        const env = await open("", {}, sources);
        byId(env, "submit")?.click();
        const seen = await serve(env, creating());
        expect(posts(seen)).toHaveLength(0);
        const message = text(env.el);
        expect(message).toContain("Elige al contacto.");
        expect(message).toContain("Escribe el concepto de la deuda.");
        expect(message).toContain("Escribe un monto mayor a cero.");
    });

    it("la categoría y una fecha distinta de hoy viajan en el cuerpo; si no, se omiten", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        choose(env, "Categoría", "GROCERIES");
        fill(env, "Fecha", "2026-12-10");
        byId(env, "submit")?.click();
        const seen = await serve(env, creating());
        const source = (posts(seen)[0]?.body as { source: Record<string, unknown> }).source;
        expect(source["category"]).toBe("GROCERIES");
        expect(source["date"]).toBe("2026-12-10T12:00:00-06:00");
    });

    it("dos clics seguidos mandan una sola petición", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        byId(env, "submit")?.click();
        byId(env, "submit")?.click();
        const seen = await serve(env, creating());
        expect(posts(seen)).toHaveLength(1);
    });
});

describe("diálogo de deuda personal: préstamo en efectivo", () => {
    it("solo ofrece cuentas de débito y efectivo y envía CASH_LOAN", async () => {
        const env = await open(`origen=prestamo`, {}, sources);
        const radios = [...env.el.querySelectorAll<HTMLElement>('[role="radio"]')].map((item) => text(item));
        expect(radios.some((label) => label.includes("Tarjeta Oro"))).toBe(false);
        expect(radios.some((label) => label.includes("Efectivo"))).toBe(true);
        choose(env, "Contacto", LUIS_ID);
        fill(env, "Concepto", "Préstamo para renta");
        fill(env, "Monto de la deuda", "1500");
        pick(env, "Efectivo");
        expect(text(byId(env, "origin-note"))).toContain("Un préstamo no se anula: se cobra.");
        byId(env, "submit")?.click();
        const seen = await serve(env, creating());
        expect(posts(seen)[0]?.body).toEqual({
            contactId: LUIS_ID,
            concept: "Préstamo para renta",
            amountInCents: 150_000,
            source: { type: "CASH_LOAN", accountId: CASH_ID },
        });
    });

    it("un 409 por fondos ata el mensaje al monto y recarga las cuentas", async () => {
        const env = await open(`origen=prestamo`, {}, sources);
        choose(env, "Contacto", LUIS_ID);
        fill(env, "Concepto", "Renta");
        fill(env, "Monto de la deuda", "99999");
        pick(env, "Efectivo");
        byId(env, "submit")?.click();
        const seen = await serve(
            env,
            creating({
                fail: 409,
                code: "insufficient_funds",
                details: [{ field: "amountInCents", message: "Insufficient funds", availableInCents: 30_000 }],
            }),
        );
        expect(text(byId(env, "form-error-panel"))).toContain(
            `No hay saldo suficiente en Efectivo: disponible ${formatMoney(30_000)}`,
        );
        expect(text(env.el)).toContain("El monto es mayor que el saldo disponible.");
        expect(seen.filter((item) => item.path === "/cuentas")).toHaveLength(1);
    });
});

describe("diálogo de deuda personal: movimiento existente", () => {
    it("con movimiento y cuenta en la URL lo pide y lo muestra elegido", async () => {
        const env = await open(`origen=movimiento&movimiento=${MOVEMENT}&cuenta=${DEBIT_ID}`, {}, sources);
        expect(env.seen.some((item) => item.path === `/cuentas/${DEBIT_ID}/movimientos/${MOVEMENT}`)).toBe(true);
        expect(text(byId(env, "chosen-movement"))).toContain("Cena en el centro");
        expect(byId(env, "change-movement")).not.toBeNull();
        choose(env, "Contacto", SOFIA_ID);
        fill(env, "Concepto", "Mi parte");
        fill(env, "Monto de la deuda", "300");
        byId(env, "submit")?.click();
        const seen = await serve(env, creating());
        expect(posts(seen)[0]?.body).toEqual({
            contactId: SOFIA_ID,
            concept: "Mi parte",
            amountInCents: 30_000,
            source: { type: "MOVEMENT", movementId: MOVEMENT },
        });
    });

    it("sin movimiento elegido el selector lista egresos, las filas con préstamo no tienen botón y exige elegir", async () => {
        const env = await open(`origen=movimiento`, {}, sources);
        const call = env.seen.find((item) => item.path === "/movimientos");
        expect(call?.params).toMatchObject({ type: "EXPENSE", sortBy: "date", order: "desc", limit: "20", page: "1" });
        expect(allById(env, "movement-option")).toHaveLength(2);
        expect(allById(env, "choose-movement")).toHaveLength(1);
        expect(text(byId(env, "cash-loan-row"))).toBe("Es un préstamo en efectivo");
        choose(env, "Contacto", SOFIA_ID);
        fill(env, "Concepto", "Mi parte");
        fill(env, "Monto de la deuda", "300");
        byId(env, "submit")?.click();
        const none = await serve(env, creating());
        expect(posts(none)).toHaveLength(0);
        expect(text(byId(env, "movement-issue"))).toBe("Elige el movimiento al que se liga la deuda.");
        byId(env, "choose-movement")?.click();
        env.fixture.detectChanges();
        expect(byId(env, "chosen-movement")).not.toBeNull();
        expect(byId(env, "change-movement")).not.toBeNull();
    });

    const typed = (env: Awaited<ReturnType<typeof open>>) => {
        const label = [...env.el.querySelectorAll("label")].find((item) =>
            item.textContent.trim().startsWith("Monto de la deuda"),
        );
        return env.el.querySelector<HTMLInputElement>(`#${label?.htmlFor ?? "-"}`)?.value;
    };

    it("el monto se rellena con el del movimiento y al cambiar de origen se retira", async () => {
        const env = await open(`origen=movimiento&movimiento=${MOVEMENT}&cuenta=${DEBIT_ID}`, {}, sources);
        expect(typed(env)).toBe(centsToInput(90_000));
        byId(env, "origin-gasto")?.click();
        env.fixture.detectChanges();
        expect(typed(env)).toBe("");
    });

    it("descuenta lo ya ligado a otras deudas", async () => {
        const env = await open(`origen=movimiento&movimiento=${MOVEMENT}&cuenta=${DEBIT_ID}`, {}, (request) =>
            request.request.url.endsWith(`/cuentas/${DEBIT_ID}/movimientos/${MOVEMENT}`)
                ? {
                      body: movement({
                          id: MOVEMENT,
                          accountId: DEBIT_ID,
                          amountInCents: 90_000,
                          receivable: [
                              {
                                  debtId: DEBT_ACTIVE,
                                  contactName: "Luis",
                                  amountInCents: 30_000,
                                  remainingInCents: 30_000,
                                  status: "ACTIVE",
                              },
                          ],
                      }),
                  }
                : sources(request),
        );
        expect(typed(env)).toBe(centsToInput(60_000));
    });

    it("no pisa un monto escrito a mano", async () => {
        const env = await open(`origen=movimiento`, {}, sources);
        fill(env, "Monto de la deuda", "300");
        byId(env, "choose-movement")?.click();
        env.fixture.detectChanges();
        expect(typed(env)).toBe("300");
    });

    it("un movimiento de la URL que ya no existe avisa que se vuelva a elegir", async () => {
        const env = await open(`origen=movimiento&movimiento=${MOVEMENT}&cuenta=${DEBIT_ID}`, {}, (request) =>
            /\/cuentas\/[^/]+\/movimientos\//.test(request.request.url)
                ? { fail: 404, code: "not_found" }
                : sources(request),
        );
        expect(text(env.el)).toContain("Alguno de los datos elegidos ya no existe. Vuelve a elegirlos.");
        expect(byId(env, "chosen-movement")).toBeNull();
    });

    it("409 y 422 del movimiento tienen su propia explicación", async () => {
        const conflict = await open(`origen=movimiento&movimiento=${MOVEMENT}&cuenta=${DEBIT_ID}`, {}, sources);
        choose(conflict, "Contacto", SOFIA_ID);
        fill(conflict, "Concepto", "Mi parte");
        fill(conflict, "Monto de la deuda", "300");
        byId(conflict, "submit")?.click();
        await serve(conflict, creating({ fail: 409, code: "conflict" }));
        expect(text(byId(conflict, "form-error-panel"))).toContain("supera lo que queda libre del movimiento");
        byId(conflict, "submit")?.click();
        await serve(conflict, creating({ fail: 422, code: "unprocessable_entity" }));
        expect(text(byId(conflict, "form-error-panel"))).toContain("Ese movimiento no se puede ligar");
    });
});

describe("diálogo de deuda personal: compra a meses", () => {
    it("con la compra en la URL la pide y envía INSTALLMENT_PURCHASE", async () => {
        const env = await open(`compra=${PURCHASE_ID}`, {}, sources);
        expect(env.seen.some((item) => item.path === `/compras-plazos/${PURCHASE_ID}`)).toBe(true);
        expect(text(byId(env, "chosen-purchase"))).toContain("Refrigerador");
        choose(env, "Contacto", LUIS_ID);
        fill(env, "Concepto", "Mi parte del refri");
        fill(env, "Monto de la deuda", "1000");
        byId(env, "submit")?.click();
        const seen = await serve(env, creating());
        expect(posts(seen)[0]?.body).toEqual({
            contactId: LUIS_ID,
            concept: "Mi parte del refri",
            amountInCents: 100_000,
            source: { type: "INSTALLMENT_PURCHASE", installmentPurchaseId: PURCHASE_ID },
        });
    });

    it("el selector pide las compras activas de la tarjeta elegida y filtra las sin cuotas", async () => {
        const env = await open(`origen=compra`, {}, (request) =>
            request.request.url.endsWith("/compras-plazos")
                ? {
                      body: {
                          data: [
                              purchase({ id: PURCHASE_ID, accountId: CARD_ID }),
                              purchase({
                                  id: "7f9b2c1e-3a4d-4e6f-8a0b-5c1d2e3f4a5c",
                                  description: "Vieja",
                                  remainingInstallments: 0,
                              }),
                          ],
                          page: 1,
                          limit: 20,
                          total: 2,
                          totalPages: 1,
                      },
                  }
                : sources(request),
        );
        pick(env, "Tarjeta Oro");
        const seen = await serve(env, (request) =>
            request.request.url.endsWith("/compras-plazos") ? sources(request) : undefined,
        );
        const call = seen.find((item) => item.path === "/compras-plazos");
        expect(call?.params).toMatchObject({ cuenta: CARD_ID, activa: "true", page: "1", limit: "20" });
        expect(allById(env, "purchase-option")).toHaveLength(1);
    });

    it("la compra que ya no existe avisa; 409 y 422 de la compra tienen su frase", async () => {
        const gone = await open(`compra=${PURCHASE_ID}`, {}, (request) =>
            request.request.url.endsWith(`/compras-plazos/${PURCHASE_ID}`)
                ? { fail: 404, code: "not_found" }
                : sources(request),
        );
        expect(text(gone.el)).toContain("Alguno de los datos elegidos ya no existe.");
        resetBody();
        const env = await open(`compra=${PURCHASE_ID}`, {}, sources);
        choose(env, "Contacto", LUIS_ID);
        fill(env, "Concepto", "Parte");
        fill(env, "Monto de la deuda", "100");
        byId(env, "submit")?.click();
        await serve(env, creating({ fail: 409, code: "conflict" }));
        expect(text(byId(env, "form-error-panel"))).toContain("ese contacto ya tiene una deuda por esta compra");
        byId(env, "submit")?.click();
        await serve(env, creating({ fail: 422, code: "unprocessable_entity" }));
        expect(text(byId(env, "form-error-panel"))).toContain(
            "Necesitas una cuenta de débito o efectivo donde cobrar.",
        );
    });
});

describe("diálogo de deuda personal: errores e idempotencia", () => {
    it("un 404 al enviar avisa y recarga personas y cuentas", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        byId(env, "submit")?.click();
        const seen = await serve(env, creating({ fail: 404, code: "not_found" }));
        expect(text(byId(env, "form-error-panel"))).toContain("Alguno de los datos elegidos ya no existe.");
        expect(seen.filter((item) => item.path === "/contactos")).toHaveLength(1);
        expect(seen.filter((item) => item.path === "/cuentas")).toHaveLength(1);
    });

    it("una persona archivada entre tanto sale de la lista y el aviso lo dice", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        byId(env, "submit")?.click();
        await serve(env, (request) => {
            if (request.request.method === "POST") {
                return { fail: 409, code: "conflict" };
            }
            return request.request.url.endsWith("/contactos")
                ? { body: contactPage(contacts().filter((item) => item.id !== SOFIA_ID)) }
                : sources(request);
        });
        expect(text(byId(env, "form-error-panel"))).toContain("Ese contacto está archivado");
        expect(valueOf(env, "Contacto")).toBe("");
    });

    it("el 409 de un gasto nuevo no se presenta como tope", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        byId(env, "submit")?.click();
        await serve(env, creating({ fail: 409, code: "conflict" }));
        expect(text(byId(env, "form-error-panel"))).toContain("los datos cambiaron");
    });

    it("un 422 del gasto nuevo explica los dos motivos", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        byId(env, "submit")?.click();
        await serve(env, creating({ fail: 422, code: "unprocessable_entity" }));
        expect(text(byId(env, "form-error-panel"))).toContain(
            "la deuda supera el gasto o no tienes una cuenta de débito o efectivo",
        );
    });

    it("un 400 con detalles liga el mensaje al campo", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        byId(env, "submit")?.click();
        await serve(
            env,
            creating({
                fail: 400,
                code: "invalid_request",
                details: [{ field: "concept", message: "Must be at most 200 characters." }],
            }),
        );
        expect(text(env.el)).toContain("El concepto admite hasta 200 caracteres.");
    });

    it("un resultado desconocido avisa, reintenta con la misma clave y tras un definitivo usa otra", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        byId(env, "submit")?.click();
        const first = await serve(env, creating({ fail: 500 }));
        const firstKey = posts(first)[0]?.key;
        expect(firstKey).toBeTruthy();
        expect(text(byId(env, "unknown-panel"))).toContain("No pudimos confirmar si se registró");
        expect(env.complete).not.toHaveBeenCalled();
        byId(env, "submit")?.click();
        const second = await serve(env, creating({ fail: 409, code: "conflict" }));
        expect(posts(second)[0]?.key).toBe(firstKey);
        byId(env, "submit")?.click();
        const third = await serve(env, creating());
        expect(posts(third)[0]?.key).not.toBe(firstKey);
    });

    it("el 429 muestra el texto del error y no cierra el modal", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        byId(env, "submit")?.click();
        await serve(env, creating({ fail: 429, code: "too_many_requests" }));
        expect(env.complete).not.toHaveBeenCalled();
        expect(text(byId(env, "form-error-panel"))).not.toBe("");
    });

    it("hasUnsavedChanges es falso al abrir, verdadero al escribir y falso tras guardar", async () => {
        const env = await open("", {}, sources);
        expect(env.instance.hasUnsavedChanges()).toBe(false);
        fillExpense(env);
        expect(env.instance.hasUnsavedChanges()).toBe(true);
        byId(env, "submit")?.click();
        await serve(env, creating());
        expect(env.instance.hasUnsavedChanges()).toBe(false);
    });

    it("la cuenta única elegida sola no cuenta como cambio al abrir", async () => {
        const env = await open("", {}, sources, { accounts: accounts().slice(0, 1) });
        expect(env.instance.hasUnsavedChanges()).toBe(false);
        fill(env, "Concepto", "algo");
        expect(env.instance.hasUnsavedChanges()).toBe(true);
    });

    it("«Cancelar» cierra el modal", async () => {
        const env = await open("", {}, sources);
        byId(env, "cancel")?.click();
        expect(env.requestClose).toHaveBeenCalledOnce();
    });

    it("elegir la persona de la URL la deja seleccionada", async () => {
        const env = await open(`persona=${LUIS_ID}`, {}, sources);
        expect(valueOf(env, "Contacto")).toBe(LUIS_ID);
    });
});

describe("diálogo de deuda personal: topes (F66)", () => {
    it("el tope no quita el contacto elegido ni se toma por resultado desconocido", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        const chosen = valueOf(env, "Contacto");
        byId(env, "submit")?.click();
        const seen = await serve(env, creating({ fail: 409, code: "limit_reached" }));
        expect(text(byId(env, "form-error-panel"))).toContain("Llegaste a un límite de la aplicación.");
        expect(valueOf(env, "Contacto")).toBe(chosen);
        expect(seen.filter((item) => item.method === "GET" && item.path === "/contactos")).toHaveLength(0);
        expect(env.complete).not.toHaveBeenCalled();
    });
});

describe("diálogo de deuda personal: vencimiento (F68 R14-R16)", () => {
    const dueInput = (env: Awaited<ReturnType<typeof open>>) =>
        env.el.querySelector<HTMLInputElement>("[data-testid='due-date-field'] input");

    it("es opcional, nace vacío con mínimo hoy y su ayuda, y con fecha viaja tal cual", async () => {
        const env = await open("", {}, sources);
        expect(dueInput(env)?.value).toBe("");
        expect(dueInput(env)?.min).toBe("2026-12-15");
        expect(text(byId(env, "due-date-field"))).toContain("Vence (opcional)");
        expect(text(byId(env, "due-date-field"))).toContain(
            "Te avisaremos antes de esa fecha. Tu contacto no recibe nada.",
        );
        fillExpense(env);
        fill(env, "Vence (opcional)", "2027-01-10");
        byId(env, "submit")?.click();
        const seen = await serve(env, creating());
        expect(posts(seen)[0]?.body).toMatchObject({ dueDate: "2027-01-10" });
    });

    it("cuenta como cambio para la confirmación de descarte", async () => {
        const env = await open("", {}, sources, { accounts: accounts().slice(0, 1) });
        expect(env.instance.hasUnsavedChanges()).toBe(false);
        fill(env, "Vence (opcional)", "2027-01-10");
        expect(env.instance.hasUnsavedChanges()).toBe(true);
    });

    it("una fecha pasada se rechaza en el campo sin enviar ni perder lo escrito", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        fill(env, "Vence (opcional)", "2026-12-14");
        byId(env, "submit")?.click();
        const seen = await serve(env, creating());
        expect(posts(seen)).toHaveLength(0);
        expect(text(byId(env, "due-date-field"))).toContain("La fecha debe ser hoy o posterior.");
        expect(valueOf(env, "Concepto")).toBe("Cena de cumpleaños");
    });

    it("el 400 del servidor en dueDate se muestra en el campo y en español", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        fill(env, "Vence (opcional)", "2027-01-10");
        byId(env, "submit")?.click();
        await serve(
            env,
            creating({
                fail: 400,
                code: "invalid_request",
                details: [{ field: "dueDate", message: "dueDate must be today or later" }],
            }),
        );
        expect(text(byId(env, "due-date-field"))).toContain("La fecha debe ser hoy o posterior.");
        expect(text(env.el)).not.toContain("today or later");
        expect(valueOf(env, "Vence (opcional)")).toBe("2027-01-10");
    });

    it("cambiar la fecha usa otra clave y un resultado desconocido repite la misma", async () => {
        const env = await open("", {}, sources);
        fillExpense(env);
        fill(env, "Vence (opcional)", "2027-01-10");
        byId(env, "submit")?.click();
        const first = await serve(env, creating({ fail: 500 }));
        byId(env, "submit")?.click();
        const second = await serve(env, creating({ fail: 500 }));
        expect(posts(second)[0]?.key).toBe(posts(first)[0]?.key);
        fill(env, "Vence (opcional)", "2027-01-11");
        byId(env, "submit")?.click();
        const third = await serve(env, creating());
        expect(posts(third)[0]?.key).not.toBe(posts(first)[0]?.key);
    });
});

describe("diálogo de deuda personal: categorías personales (F69 R13, R16)", () => {
    const PETS = ownCategoryId(1);
    const own = () => categoryList([...personalCategories(), category(PETS, "Mascotas")]);
    const withCategories: Router_ = (request) =>
        request.request.url.endsWith("/api/v1/categorias") ? { body: own() } : sources(request);

    it.each([
        ["unknown_category", "La categoría ya no existe. Elige otra."],
        ["category_archived", "Esa categoría está archivada. Elige otra."],
    ])("manda el id propio y un 422 %s marca y vacía el campo", async (reason, message) => {
        realCategories();
        const env = await open("", {}, withCategories);
        choose(env, "Contacto", LUIS_ID);
        fill(env, "Concepto", "Parte");
        fill(env, "Monto de la deuda", "100");
        fillExpense(env);
        choose(env, "Categoría", PETS);
        byId(env, "submit")?.click();
        const reject: Router_ = (request) =>
            request.request.method === "POST"
                ? {
                      fail: 422,
                      code: "unprocessable_entity",
                      details: [{ field: "source.category", reason, message: "x" }],
                  }
                : withCategories(request);
        const seen = await serve(env, reject);
        const post = seen.find((entry) => entry.method === "POST");
        expect((post?.body as { source: { category: string } }).source.category).toBe(PETS);
        expect(seen.some((entry) => entry.path === "/categorias")).toBe(true);
        expect(text(env.el)).toContain(message);
        const select = env.el.querySelector<HTMLSelectElement>("select:has(option[value='GROCERIES'])");
        expect(select?.value).toBe("");
    });

    it("con la lista en error muestra el aviso con reintento", async () => {
        realCategories();
        const env = await open("", {}, (request) =>
            request.request.url.endsWith("/api/v1/categorias")
                ? { fail: 500, code: "internal_server_error" }
                : sources(request),
        );
        expect(text(env.el)).toContain("No pudimos cargar las categorías.");
    });
});
