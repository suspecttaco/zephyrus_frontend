import { DIALOG_DATA } from "@angular/cdk/dialog";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ModalSession, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton, queryInput, spacedText } from "@app/testing/dom";
import { account, creditAccount, creditSummary, summary } from "../account-fixtures";
import type { Account, AccountSummary } from "../account-model";
import type { CardCutoff } from "./cutoff-model";
import { cutoffSettled, cutoffWithStatement, EFECTIVO_ID, NOMINA_ID, paymentResult, VISA_ID } from "./cutoff-fixtures";
import { PaymentFormDialogComponent } from "./payment-form-dialog.component";

const API = "/api/v1";
const OTHER_CARD = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c99";

const VISA_SUMMARY = creditSummary({
    accountId: VISA_ID,
    name: "Visa",
    balanceInCents: 88_000,
    installmentDebtInCents: 300_000,
});
const NOMINA = account({ id: NOMINA_ID, name: "Nomina", balanceInCents: 450_000 });
const EFECTIVO = account({ id: EFECTIVO_ID, name: "Efectivo", type: "CASH", balanceInCents: 100_000 });
const VISA = creditAccount({ id: VISA_ID, name: "Visa", balanceInCents: 88_000 });

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 14; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

const fail = (status: number, code: string, details?: unknown[]) => ({
    body: { error: { code, message: "x", ...(details ? { details } : {}) } },
    init: { status, statusText: "e" },
});

interface Load {
    summary?: AccountSummary | "error" | "missing";
    accounts?: Account[] | "error";
    cutoffs?: CardCutoff[] | "error";
}

async function open(params: Record<string, string> = { id: VISA_ID }, load: Load | "pending" = {}) {
    const requestClose = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const session = new ModalSession(convertToParamMap(params), "2xl", "t", "d", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role: signal("MEMBER") } },
            { provide: DIALOG_DATA, useValue: { session } },
            { provide: NOW, useValue: () => new Date("2026-12-14T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(PaymentFormDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const el = fixture.nativeElement as HTMLElement;
    const view = {
        fixture,
        http,
        el,
        session,
        requestClose,
        complete,
        text: () => el.textContent.replace(/\s+/g, " ").trim(),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        summaryReq: (id = VISA_ID) => http.expectOne({ method: "GET", url: `${API}/cuentas/${id}/resumen` }),
        accountsReq: () => http.expectOne({ method: "GET", url: `${API}/accounts` }),
        cutoffsReq: () => http.expectOne({ method: "GET", url: `${API}/cuentas/cortes` }),
        postReqs: () => http.match({ method: "POST", url: `${API}/cuentas/${VISA_ID}/pagos` }),
        amount: () => queryInput(el, "#zx-payment-amount"),
        date: () => queryInput(el, "#zx-payment-date"),
        description: () => queryInput(el, "#zx-payment-description"),
        origins: () => [...el.querySelectorAll<HTMLButtonElement>("zx-payment-origin-choice [role='radio']")],
        submitButton: () => queryButton(el, "button[type='submit']"),
        link: (name: string) => [...el.querySelectorAll("a")].find((a) => spacedText(a).startsWith(name)),
        formError: () =>
            el.querySelector("[data-testid='form-error-panel'] zx-alert")?.textContent.replace(/\s+/g, " ").trim() ??
            null,
        type(input: HTMLInputElement, value: string) {
            input.value = value;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            fixture.detectChanges();
        },
        pickOrigin(index: number) {
            view.origins()[index].click();
            fixture.detectChanges();
        },
        async submit() {
            query(el, "form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
            await settle(fixture);
        },
        async answer(data: Load) {
            const requested: string | undefined = Object.hasOwn(params, "id") ? params["id"] : undefined;
            if (requested !== undefined) {
                const reply = data.summary ?? VISA_SUMMARY;
                if (reply === "error") {
                    const err = fail(500, "internal_server_error");
                    view.summaryReq(requested).flush(err.body, err.init);
                } else if (reply === "missing") {
                    const err = fail(404, "not_found");
                    view.summaryReq(requested).flush(err.body, err.init);
                } else {
                    view.summaryReq(requested).flush(reply);
                }
            }
            if (data.accounts === "error") {
                const err = fail(500, "internal_server_error");
                view.accountsReq().flush(err.body, err.init);
            } else {
                view.accountsReq().flush(data.accounts ?? [NOMINA, VISA]);
            }
            if (data.cutoffs === "error") {
                const err = fail(500, "internal_server_error");
                view.cutoffsReq().flush(err.body, err.init);
            } else {
                view.cutoffsReq().flush(data.cutoffs ?? []);
            }
            await settle(fixture);
        },
    };
    if (load !== "pending") {
        await view.answer(load);
    }
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("PaymentFormDialogComponent: textos y campos del diseño", () => {
    it("muestra título, subtítulo con la deuda cargada, campos con sus textos y el pie del diseño", async () => {
        const view = await open();
        expect(query(view.el, "h2").textContent.trim()).toBe("Pagar tarjeta");
        expect(view.text()).toContain("Visa · Deuda cargada: $880.00");
        expect(view.text()).toContain("Cuenta de origen");
        expect(view.text()).toContain("Máximo: $880.00");
        expect(view.amount().getAttribute("placeholder")).toBe("0.00");
        expect(view.amount().getAttribute("inputmode")).toBe("decimal");
        expect(view.description().getAttribute("placeholder")).toBe("Pago a Visa");
        expect(view.text()).toContain("Opcional. Si la dejas vacía, la tarjeta registra su descripción habitual.");
        expect(view.text()).toContain("Pagar toda la deuda cargada");
        expect(view.date().type).toBe("date");
        expect(view.submitButton().textContent.trim()).toBe("Confirmar pago");
        const cancel = [...view.el.querySelectorAll("footer button")].find((b) => b.textContent.trim() === "Cancelar");
        expect(cancel).toBeDefined();
    });

    it("«Cancelar» pide cerrar el modal", async () => {
        const view = await open();
        const cancel = [...view.el.querySelectorAll<HTMLButtonElement>("footer button")].find(
            (b) => b.textContent.trim() === "Cancelar",
        );
        cancel?.click();
        expect(view.requestClose).toHaveBeenCalledTimes(1);
    });

    it("el origen solo ofrece cuentas de débito y efectivo, con su tipo y su saldo", async () => {
        const view = await open(undefined, {
            accounts: [NOMINA, EFECTIVO, VISA, creditAccount({ id: OTHER_CARD, name: "Oro" })],
        });
        const tiles = view.origins().map((b) => spacedText(b));
        expect(tiles).toHaveLength(2);
        expect(tiles[0]).toContain("Nomina");
        expect(tiles[0]).toContain("Débito · Saldo");
        expect(tiles[0]).toContain("$4,500.00");
        expect(tiles[1]).toContain("Efectivo · Saldo");
        expect(tiles[1]).toContain("$1,000.00");
        expect(tiles.join(" ")).not.toContain("Oro");
    });

    it("preselecciona la única cuenta de origen y no preselecciona con varias", async () => {
        const one = await open();
        expect(one.origins()[0].getAttribute("aria-checked")).toBe("true");
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const two = await open(undefined, { accounts: [NOMINA, EFECTIVO, VISA] });
        expect(two.origins().every((b) => b.getAttribute("aria-checked") === "false")).toBe(true);
    });

    it("la fecha es hoy por defecto y la descripción queda vacía", async () => {
        const view = await open();
        expect(view.date().value).toBe("2026-12-14");
        expect(view.description().value).toBe("");
    });

    it("el atajo «Pagar toda la deuda cargada» escribe 880.00 y el monto no se prellena", async () => {
        const view = await open();
        expect(view.amount().value).toBe("");
        [...view.el.querySelectorAll("button")]
            .find((b) => b.textContent.includes("Pagar toda la deuda cargada"))
            ?.click();
        view.fixture.detectChanges();
        expect(view.amount().value).toBe("880.00");
    });

    it("pulsar el atajo no quita el foco al campo de origen y no muestra «Elige la cuenta de origen.»", async () => {
        const view = await open(undefined, { accounts: [NOMINA, EFECTIVO, VISA] });
        const shortcut = [...view.el.querySelectorAll("button")].find((b) =>
            b.textContent.includes("Pagar toda la deuda cargada"),
        );
        const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
        shortcut?.dispatchEvent(down);
        shortcut?.click();
        view.fixture.detectChanges();
        expect(down.defaultPrevented).toBe(true);
        expect(view.amount().value).toBe("880.00");
        expect(view.text()).not.toContain("Elige la cuenta de origen.");
    });

    it("la nota de la reserva aparece solo con installmentDebtInCents > 0", async () => {
        const reserved = await open();
        expect(reserved.text()).toContain(
            "La reserva de $3,000.00 de tus compras a meses no se paga aquí: cada mensualidad se carga completa al inicio de su ciclo.",
        );
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const plain = await open(undefined, { summary: { ...VISA_SUMMARY, installmentDebtInCents: 0 } });
        expect(plain.text()).not.toContain("La reserva de");
    });

    it("sin día de corte la nota de la reserva y el vacío hablan de la fecha de cada mensualidad", async () => {
        const reserved = await open(undefined, { summary: { ...VISA_SUMMARY, cutOffDay: null } });
        expect(reserved.text()).toContain("cada mensualidad se carga completa en su fecha.");
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const empty = await open(undefined, { summary: { ...VISA_SUMMARY, balanceInCents: 0, cutOffDay: null } });
        expect(empty.text()).toContain("las mensualidades de tus compras a meses se cargan solas en su fecha.");
    });

    it("con día de corte el vacío dice que las mensualidades se cargan al inicio de cada ciclo", async () => {
        const view = await open(undefined, { summary: { ...VISA_SUMMARY, balanceInCents: 0, cutOffDay: 18 } });
        expect(view.text()).toContain(
            "Los pagos se aplican al saldo ya cargado; las mensualidades de tus compras a meses se cargan solas al inicio de cada ciclo.",
        );
    });

    it("no trae vista previa del pago ni lista de tarjetas: la tarjeta es la de la ruta", async () => {
        const view = await open(undefined, {
            accounts: [NOMINA, VISA, creditAccount({ id: OTHER_CARD, name: "Oro" })],
        });
        view.type(view.amount(), "500");
        await settle(view.fixture);
        expect(view.el.querySelector("[data-testid='preview-panel']")).toBeNull();
        expect(view.text()).not.toContain("tras el pago");
        expect(view.el.querySelector("select")).toBeNull();
        expect(view.text()).not.toContain("Tarjeta a pagar");
        expect(view.text()).toContain("Visa · Deuda cargada: $880.00");
    });
});

describe("PaymentFormDialogComponent: saldo de las cuentas de origen", () => {
    const POBRE = account({ id: "0f1e2d3c-4b5a-4968-8776-655443322110", name: "Poca", balanceInCents: 10_000 });

    it("sin monto ninguna casilla avisa de saldo insuficiente", async () => {
        const view = await open(undefined, { accounts: [NOMINA, POBRE, VISA] });
        expect(view.text()).not.toContain("Saldo insuficiente");
    });

    it("con un monto mayor que el saldo de una cuenta, solo esa casilla lo dice y sigue pudiéndose elegir", async () => {
        const view = await open(undefined, { accounts: [NOMINA, POBRE, VISA] });
        view.type(view.amount(), "500");
        await settle(view.fixture);
        const tiles = view.origins().map((b) => spacedText(b));
        expect(tiles[0]).not.toContain("Saldo insuficiente");
        expect(tiles[1]).toContain("Poca");
        expect(tiles[1]).toContain("Saldo insuficiente");
        view.pickOrigin(1);
        expect(view.origins()[1].getAttribute("aria-checked")).toBe("true");
        expect(view.submitButton().getAttribute("aria-disabled")).toBeNull();
    });

    it("el aviso se quita al bajar el monto hasta el saldo", async () => {
        const view = await open(undefined, { accounts: [NOMINA, POBRE, VISA] });
        view.type(view.amount(), "500");
        await settle(view.fixture);
        view.type(view.amount(), "100");
        await settle(view.fixture);
        expect(view.text()).not.toContain("Saldo insuficiente");
    });
});

describe("PaymentFormDialogComponent: estado de la tarjeta (por pagar)", () => {
    it("con por pagar > 0 el subtítulo suma el importe por pagar y su fecha límite", async () => {
        const view = await open(undefined, { cutoffs: [cutoffWithStatement({ accountId: VISA_ID })] });
        const subtitle = query(view.el, "header p").textContent.replace(/\s+/g, " ");
        expect(subtitle).toContain("Visa · Deuda cargada: $880.00 · Por pagar: $1,000.00 · Vence el");
        expect(subtitle).toMatch(/Vence el .*2026/);
    });

    it("con por pagar en cero el subtítulo queda solo con la deuda cargada", async () => {
        const view = await open(undefined, { cutoffs: [cutoffSettled({ accountId: VISA_ID })] });
        const subtitle = query(view.el, "header p").textContent.replace(/\s+/g, " ").trim();
        expect(subtitle).toBe("Visa · Deuda cargada: $880.00");
    });

    it("si falla la lista de cortes el formulario se pinta igual, sin aviso nuevo", async () => {
        const view = await open(undefined, { cutoffs: "error" });
        expect(view.el.querySelector("form")).not.toBeNull();
        expect(query(view.el, "header p").textContent.replace(/\s+/g, " ").trim()).toBe(
            "Visa · Deuda cargada: $880.00",
        );
        expect(view.formError()).toBeNull();
    });
});

describe("PaymentFormDialogComponent: estados", () => {
    it("mientras carga muestra el esqueleto accesible y sin pie", async () => {
        const view = await open(undefined, "pending");
        const skeleton = query(view.el, "zx-payment-form-skeleton");
        expect(skeleton.getAttribute("role")).toBe("status");
        expect(skeleton.getAttribute("aria-busy")).toBe("true");
        expect(view.el.querySelector("footer button")).toBeNull();
        view.summaryReq();
        view.accountsReq();
        view.cutoffsReq();
    });

    it("una tarjeta sin deuda muestra el estado, no el formulario, y los enlaces", async () => {
        const view = await open(undefined, { summary: { ...VISA_SUMMARY, balanceInCents: 0 } });
        expect(view.text()).toContain("Esta tarjeta no tiene deuda cargada");
        expect(view.text()).toContain("Los pagos se aplican al saldo ya cargado");
        expect(view.el.querySelector("form")).toBeNull();
        expect(view.el.querySelector("footer button")).toBeNull();
        expect(view.link("Ver ciclo")?.getAttribute("href")).toBe(`/cuentas/${VISA_ID}`);
        expect(view.link("Ver compras a plazos")?.getAttribute("href")).toBe("/movimientos?vista=plazos");
    });

    it("sin reserva de compras a meses no ofrece el enlace a plazos", async () => {
        const view = await open(undefined, {
            summary: { ...VISA_SUMMARY, balanceInCents: 0, installmentDebtInCents: 0 },
        });
        expect(view.link("Ver compras a plazos")).toBeUndefined();
    });

    it("sin cuentas de origen pide crear una cuenta con el modal de alta", async () => {
        const view = await open(undefined, { accounts: [VISA] });
        expect(view.text()).toContain("Necesitas una cuenta de débito o efectivo para pagar");
        expect(view.link("Crear cuenta")?.getAttribute("href")).toBe("/(modal:cuenta/nueva)");
        expect(view.el.querySelector("form")).toBeNull();
    });

    it("una cuenta que no es de crédito muestra el estado de «solo tarjetas»", async () => {
        const view = await open(undefined, {
            summary: summary({ accountId: VISA_ID, name: "Nomina" }),
            accounts: [NOMINA],
        });
        expect(view.text()).toContain("Solo las tarjetas de crédito tienen cortes y pagos");
    });

    it("el 404 del resumen es un estado sin reintento", async () => {
        const view = await open(undefined, { summary: "missing", accounts: [NOMINA] });
        expect(view.text()).toContain("No encontramos lo que buscas");
        expect([...view.el.querySelectorAll("button")].some((b) => b.textContent.includes("Reintentar"))).toBe(false);
    });

    it("un error de carga ofrece «Reintentar» y vuelve a pedir las tres llamadas", async () => {
        const view = await open(undefined, { summary: "error", accounts: [NOMINA] });
        expect(view.text()).toContain("No pudimos cargar el formulario de pago");
        [...view.el.querySelectorAll("button")].find((b) => b.textContent.includes("Reintentar"))?.click();
        await settle(view.fixture);
        await view.answer({ accounts: [NOMINA, VISA] });
        expect(view.el.querySelector("form")).not.toBeNull();
    });

    it("si fallan las cuentas muestra el error de carga", async () => {
        const view = await open(undefined, { accounts: "error" });
        expect(view.text()).toContain("No pudimos cargar el formulario de pago");
        expect(view.el.querySelector("form")).toBeNull();
    });
});

describe("PaymentFormDialogComponent: validación", () => {
    it("sin datos muestra los mensajes de origen y de monto, no envía y lleva el foco al primer campo inválido", async () => {
        const view = await open(undefined, { accounts: [NOMINA, EFECTIVO, VISA] });
        await view.submit();
        expect(view.text()).toContain("Elige la cuenta de origen.");
        expect(view.text()).toContain("Escribe un monto mayor que cero, por ejemplo 1,250.50.");
        expect(view.postReqs()).toHaveLength(0);
        expect(view.el.querySelector("form")?.contains(document.activeElement)).toBe(true);
    });

    it("con origen elegido el primer inválido es el monto y recibe el foco", async () => {
        const view = await open();
        await view.submit();
        expect(view.text()).toContain("Escribe un monto mayor que cero");
        expect(document.activeElement).toBe(view.amount());
        expect(view.amount().getAttribute("aria-invalid")).toBe("true");
    });

    it("un monto igual a la deuda es válido y una unidad mayor se bloquea sin petición", async () => {
        const view = await open();
        view.type(view.amount(), "880.01");
        await view.submit();
        expect(view.text()).toContain("El monto es mayor que la deuda cargada ($880.00).");
        expect(view.postReqs()).toHaveLength(0);
        view.type(view.amount(), "880.00");
        await view.submit();
        const [post] = view.postReqs();
        expect(post.request.body).toEqual({ sourceAccountId: NOMINA_ID, amountInCents: 88_000 });
        post.flush(paymentResult({ balanceInCents: 0 }));
        await settle(view.fixture);
    });

    it("una fecha no válida y una descripción de más de 1000 caracteres se rechazan en el cliente", async () => {
        const view = await open();
        view.type(view.amount(), "10");
        view.type(view.date(), "");
        view.type(view.description(), "x".repeat(1001));
        await view.submit();
        expect(view.text()).toContain("Escribe una fecha válida.");
        expect(view.text()).toContain("La descripción admite hasta 1000 caracteres.");
        expect(view.postReqs()).toHaveLength(0);
    });
});

describe("PaymentFormDialogComponent: envío y errores", () => {
    async function ready() {
        const view = await open();
        view.type(view.amount(), "500");
        return view;
    }

    it("dos pulsaciones envían un solo POST con el cuerpo exacto y el botón dice «Registrando…»", async () => {
        const view = await ready();
        view.type(view.description(), " Parcial ");
        view.type(view.date(), "2026-12-20");
        const first = view.submit();
        const second = view.submit();
        await Promise.all([first, second]);
        const posts = view.postReqs();
        expect(posts).toHaveLength(1);
        expect(posts[0].request.body).toEqual({
            sourceAccountId: NOMINA_ID,
            amountInCents: 50_000,
            description: "Parcial",
            date: "2026-12-20T12:00:00-06:00",
        });
        expect(spacedText(view.submitButton())).toBe("Registrando…");
        expect(view.submitButton().getAttribute("aria-busy")).toBe("true");
        posts[0].flush(paymentResult());
        await settle(view.fixture);
    });

    it("insufficient_funds con el disponible muestra el aviso literal, el error del campo y refresca las cuentas", async () => {
        const view = await ready();
        const send = view.submit();
        await settle(view.fixture);
        const err = fail(409, "insufficient_funds", [
            { field: "amountInCents", message: "Insufficient funds.", availableInCents: 450_000 },
        ]);
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.fixture);
        await send;
        view.accountsReq().flush([{ ...NOMINA, balanceInCents: 450_000 }, VISA]);
        await settle(view.fixture);
        expect(view.text()).toContain("Saldo insuficiente en «Nomina». Disponible: $4,500.00.");
        expect(view.text()).toContain("El monto es mayor que el saldo disponible.");
        expect(view.amount().value).toBe("500");
        expect(view.text()).toContain("Deuda cargada: $880.00");
    });

    it("insufficient_funds sin details no inventa el «Disponible»", async () => {
        const view = await ready();
        void view.submit();
        await settle(view.fixture);
        const err = fail(409, "insufficient_funds");
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.fixture);
        view.accountsReq().flush([NOMINA, VISA]);
        await settle(view.fixture);
        expect(view.text()).toContain("Saldo insuficiente en «Nomina».");
        expect(view.text()).not.toContain("Disponible: $");
    });

    it("conflict muestra un texto distinto, sin «saldo insuficiente», y refresca el resumen para actualizar el tope", async () => {
        const view = await ready();
        void view.submit();
        await settle(view.fixture);
        const err = fail(409, "conflict");
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.fixture);
        expect(view.text()).toContain(
            "No se pudo registrar el pago: la tarjeta ya no tiene deuda cargada o el monto supera lo que debe. Revisa la deuda e inténtalo de nuevo.",
        );
        expect(view.text()).toContain("El monto supera la deuda cargada.");
        expect(view.text().toLowerCase()).not.toContain("saldo insuficiente");
        view.http.expectNone(`${API}/accounts`);
        view.summaryReq().flush({ ...VISA_SUMMARY, balanceInCents: 30_000 });
        await settle(view.fixture);
        expect(view.text()).toContain("Máximo: $300.00");
        expect(view.amount().value).toBe("500");
    });

    it("conflict con la deuda refrescada en cero pasa al estado «sin deuda»", async () => {
        const view = await ready();
        void view.submit();
        await settle(view.fixture);
        const err = fail(409, "conflict");
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.fixture);
        view.summaryReq().flush({ ...VISA_SUMMARY, balanceInCents: 0 });
        await settle(view.fixture);
        expect(view.text()).toContain("Esta tarjeta no tiene deuda cargada");
        expect(view.el.querySelector("form")).toBeNull();
    });

    it("404 avisa que la tarjeta o la cuenta ya no existe y, si la tarjeta desapareció, pasa al estado de no encontrada", async () => {
        const view = await ready();
        void view.submit();
        await settle(view.fixture);
        const err = fail(404, "not_found");
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.fixture);
        expect(view.text()).toContain("La tarjeta o la cuenta de origen ya no existe.");
        view.accountsReq().flush([VISA, EFECTIVO]);
        await settle(view.fixture);
        const gone = fail(404, "not_found");
        view.summaryReq().flush(gone.body, gone.init);
        await settle(view.fixture);
        expect(view.text()).toContain("No encontramos lo que buscas");
        expect(view.el.querySelector("form")).toBeNull();
        expect(view.complete).not.toHaveBeenCalled();
    });

    it("403 muestra el texto central de permiso y conserva los datos", async () => {
        const view = await ready();
        void view.submit();
        await settle(view.fixture);
        const err = fail(403, "forbidden");
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.fixture);
        expect(view.text()).toContain("No tienes permiso para hacer esto.");
        expect(view.amount().value).toBe("500");
    });

    it.each([
        ["la red", undefined],
        ["un 500", fail(500, "internal_server_error")],
    ])("%s deja el resultado desconocido con enlace al historial, sin refresco y con los datos", async (_name, err) => {
        const view = await ready();
        void view.submit();
        await settle(view.fixture);
        if (err) {
            view.postReqs()[0].flush(err.body, err.init);
        } else {
            view.postReqs()[0].error(new ProgressEvent("error"));
        }
        await settle(view.fixture);
        expect(view.text()).toContain(
            "No pudimos confirmar si el pago se registró. Revisa el historial de pagos antes de volver a intentarlo.",
        );
        const history = view.link("Ver historial");
        expect(history?.getAttribute("href")).toBe(`/cuentas/${VISA_ID}?vista=pagos`);
        expect(view.amount().value).toBe("500");
        view.http.expectNone(`${API}/accounts`);
        view.http.expectNone(`${API}/cuentas/${VISA_ID}/resumen`);
    });

    it("un 400 con Invalid format. en date lo muestra en el campo y conserva lo escrito", async () => {
        const view = await ready();
        view.type(view.description(), "Parcial");
        void view.submit();
        await settle(view.fixture);
        const err = fail(400, "invalid_request", [{ field: "date", message: "Invalid format." }]);
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.fixture);
        expect(query(view.el, "#zx-payment-date-errors").textContent).toContain("Escribe una fecha válida.");
        expect(view.amount().value).toBe("500");
        expect(view.description().value).toBe("Parcial");
    });
});

describe("PaymentFormDialogComponent: éxito y descarte", () => {
    it("avisa con las cifras de la respuesta y cierra con el evento «card-paid» sin navegar", async () => {
        const view = await open();
        view.type(view.amount(), "180");
        void view.submit();
        await settle(view.fixture);
        view.postReqs()[0].flush(paymentResult());
        await settle(view.fixture);
        expect(view.toasts()).toEqual(["Pago de $500.00 registrado. Deuda cargada de «Visa»: $700.00."]);
        expect(view.complete).toHaveBeenCalledWith({ type: "card-paid", id: VISA_ID });
    });

    it("hasUnsavedChanges es falso al abrir y con el origen elegido, y verdadero con el monto escrito", async () => {
        const view = await open();
        const component = view.fixture.componentInstance;
        expect(component.hasUnsavedChanges()).toBe(false);
        view.type(view.amount(), "10");
        expect(component.hasUnsavedChanges()).toBe(true);
        view.type(view.amount(), "");
        expect(component.hasUnsavedChanges()).toBe(false);
        view.type(view.description(), "Pago");
        expect(component.hasUnsavedChanges()).toBe(true);
    });

    it("elegir otro origen cuenta como cambio sin guardar", async () => {
        const view = await open(undefined, { accounts: [NOMINA, EFECTIVO, VISA] });
        view.pickOrigin(1);
        expect(view.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
        expect(view.origins()[1].getAttribute("aria-checked")).toBe("true");
    });
});
