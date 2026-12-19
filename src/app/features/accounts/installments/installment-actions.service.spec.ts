import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { ConfirmDialogService, ToastService } from "@app/shared";
import { advancedPurchase, cancelledPurchase, paymentResult, purchase, PURCHASE_ID } from "./installment-fixtures";
import { InstallmentActions } from "./installment-actions.service";

const URL = `/api/v1/compras-plazos/${PURCHASE_ID}`;

function setup(accepts = true) {
    const confirm = vi.fn().mockResolvedValue(accepts);
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    const toasts = TestBed.inject(ToastService);
    return {
        actions: TestBed.inject(InstallmentActions),
        http: TestBed.inject(HttpTestingController),
        confirm,
        messages: () => toasts.toasts().map((toast) => toast.message),
    };
}

const flushAsync = () => new Promise((resolve) => setTimeout(resolve, 0));
const fail = (status: number, code: string) => ({
    body: { error: { code, message: "x" } },
    init: { status, statusText: "e" },
});

describe("InstallmentActions.pay", () => {
    it("pide confirmación con el texto de la mensualidad y no envía si se rechaza", async () => {
        const { actions, http, confirm } = setup(false);
        const outcome = await actions.pay(purchase({ paidInstallments: 1, nextChargeAmountInCents: 50_000 }), "Oro");
        expect(outcome).toEqual({ kind: "kept" });
        const options = confirm.mock.calls[0]?.[0] as { title: string; message: string; confirmLabel: string };
        expect(options.title).toBe("Pagar la mensualidad 2 de 6");
        expect(options.message).toBe(
            "Se cargará $500.00 a «Oro» como un egreso por la mensualidad de este ciclo de «Refrigerador». Esta acción no se puede deshacer.",
        );
        expect(options.confirmLabel).toBe("Pagar mensualidad");
        http.expectNone(`${URL}/pagar`);
    });

    it("al aceptar envía un solo POST {} aunque se llame dos veces y avisa con el importe del movimiento", async () => {
        const { actions, http, messages } = setup();
        const current = purchase({ paidInstallments: 1 });
        const first = actions.pay(current, "Oro");
        const second = await actions.pay(current, "Oro");
        expect(second).toEqual({ kind: "kept" });
        expect(actions.isBusy(PURCHASE_ID)).toBe(true);
        await flushAsync();
        const req = http.expectOne(`${URL}/pagar`);
        expect(req.request.body).toEqual({});
        const updated = purchase({ paidInstallments: 2, remainingInstallments: 4, remainingDebtInCents: 200_000 });
        req.flush(paymentResult(updated, 50_000));
        expect(await first).toEqual({ kind: "updated", purchase: updated });
        expect(messages()).toEqual(["Mensualidad 2 de 6 pagada: $500.00."]);
        expect(actions.isBusy(PURCHASE_ID)).toBe(false);
    });

    it("409 con la compra activa vuelve a pedirla y avisa que el ciclo ya está cargado", async () => {
        const { actions, http, messages } = setup();
        const pending = actions.pay(purchase(), "Oro");
        await flushAsync();
        const err = fail(409, "conflict");
        http.expectOne(`${URL}/pagar`).flush(err.body, err.init);
        await flushAsync();
        const fresh = purchase({ paidInstallments: 1, nextChargeDate: "2027-01-15" });
        http.expectOne({ method: "GET", url: URL }).flush(fresh);
        expect(await pending).toEqual({ kind: "refreshed", purchase: fresh });
        expect(messages()).toEqual(["La mensualidad de este ciclo ya está cargada."]);
    });

    it("409 con la compra inactiva avisa que ya no está activa", async () => {
        const { actions, http, messages } = setup();
        const pending = actions.pay(purchase(), "Oro");
        await flushAsync();
        const err = fail(409, "conflict");
        http.expectOne(`${URL}/pagar`).flush(err.body, err.init);
        await flushAsync();
        http.expectOne({ method: "GET", url: URL }).flush(cancelledPurchase());
        expect((await pending).kind).toBe("refreshed");
        expect(messages()).toEqual(["Esta compra ya no está activa."]);
    });

    const CLOSING = "an installment of this purchase was already charged for the cycle that closes today";
    const CYCLE = "the installment of the current cycle is already charged";
    const NOTICE_CLOSING = "Hoy es día de corte y ya se cargó una mensualidad del ciclo que cierra hoy.";
    const NOTICE_CYCLE = "La mensualidad de este ciclo ya está cargada.";

    it.each([
        ["motivo del día de corte", "installmentPurchase", CLOSING, true, NOTICE_CLOSING],
        ["motivo de ciclo", "installmentPurchase", CYCLE, true, NOTICE_CYCLE],
        ["mensaje desconocido en inglés", "installmentPurchase", "something new happened", true, NOTICE_CYCLE],
        [
            "mensaje desconocido con compra inactiva",
            "installmentPurchase",
            "something new",
            false,
            "Esta compra ya no está activa.",
        ],
        ["campo distinto", "other", CLOSING, true, NOTICE_CYCLE],
    ])(
        "409 con details (%s) muestra el aviso en español, relee una vez y devuelve refreshed",
        async (_n, field, message, active, notice) => {
            const { actions, http, messages } = setup();
            const pending = actions.pay(purchase(), "Oro");
            await flushAsync();
            http.expectOne(`${URL}/pagar`).flush(
                { error: { code: "conflict", message: "x", details: [{ field, message }] } },
                { status: 409, statusText: "e" },
            );
            await flushAsync();
            const fresh = active
                ? purchase({ paidInstallments: 1, nextChargeDate: "2027-02-18" })
                : cancelledPurchase();
            http.expectOne({ method: "GET", url: URL }).flush(fresh);
            expect(await pending).toEqual({ kind: "refreshed", purchase: fresh });
            expect(messages()).toEqual([notice]);
            expect(messages().join(" ")).not.toMatch(/installment|charged/);
        },
    );

    it("404 devuelve «gone» y avisa que la compra ya no existe", async () => {
        const { actions, http, messages } = setup();
        const pending = actions.pay(purchase(), "Oro");
        await flushAsync();
        const err = fail(404, "not_found");
        http.expectOne(`${URL}/pagar`).flush(err.body, err.init);
        expect(await pending).toEqual({ kind: "gone" });
        expect(messages()).toEqual(["Esta compra ya no existe."]);
    });

    it.each([
        [403, "forbidden", "No tienes permiso para hacer esto."],
        [500, "internal_server_error", "Algo salió mal de nuestro lado. Inténtalo más tarde."],
    ])("%d conserva el estado y avisa con el texto central", async (status, code, text) => {
        const { actions, http, messages } = setup();
        const pending = actions.pay(purchase(), "Oro");
        await flushAsync();
        const err = fail(status, code);
        http.expectOne(`${URL}/pagar`).flush(err.body, err.init);
        expect(await pending).toEqual({ kind: "kept" });
        expect(messages()).toEqual([text]);
        expect(actions.isBusy(PURCHASE_ID)).toBe(false);
    });

    it("un error de red conserva el estado", async () => {
        const { actions, http, messages } = setup();
        const pending = actions.pay(purchase(), "Oro");
        await flushAsync();
        http.expectOne(`${URL}/pagar`).error(new ProgressEvent("error"));
        expect(await pending).toEqual({ kind: "kept" });
        expect(messages()).toEqual(["No hay conexión con el servidor. Revisa tu red."]);
    });
});

describe("InstallmentActions.cancel", () => {
    it("confirma de forma destructiva con «Conservar plan», envía {} y avisa", async () => {
        const { actions, http, confirm, messages } = setup();
        const pending = actions.cancel(purchase(), "Oro");
        await flushAsync();
        const options = confirm.mock.calls[0]?.[0] as Record<string, unknown>;
        expect(options["title"]).toBe("¿Cancelar «Refrigerador»?");
        expect(options["destructive"]).toBe(true);
        expect(options["confirmLabel"]).toBe("Cancelar plan");
        expect(options["cancelLabel"]).toBe("Conservar plan");
        const req = http.expectOne(`${URL}/cancelar`);
        expect(req.request.body).toEqual({});
        req.flush(cancelledPurchase());
        expect(await pending).toMatchObject({ kind: "updated" });
        expect(messages()).toEqual(["Plan cancelado. El reembolso aparece en los movimientos de la tarjeta."]);
    });

    it("«Conservar plan» no envía nada", async () => {
        const { actions, http } = setup(false);
        expect(await actions.cancel(purchase(), "Oro")).toEqual({ kind: "kept" });
        http.expectNone(`${URL}/cancelar`);
    });

    it("409 vuelve a pedir la compra y avisa que ya estaba liquidada o cancelada", async () => {
        const { actions, http, messages } = setup();
        const pending = actions.cancel(purchase(), "Oro");
        await flushAsync();
        const err = fail(409, "conflict");
        http.expectOne(`${URL}/cancelar`).flush(err.body, err.init);
        await flushAsync();
        http.expectOne({ method: "GET", url: URL }).flush(cancelledPurchase());
        expect((await pending).kind).toBe("refreshed");
        expect(messages()).toEqual(["Esta compra ya estaba liquidada o cancelada."]);
    });

    it("404 devuelve «gone»", async () => {
        const { actions, http } = setup();
        const pending = actions.cancel(purchase(), "Oro");
        await flushAsync();
        const err = fail(404, "not_found");
        http.expectOne(`${URL}/cancelar`).flush(err.body, err.init);
        expect(await pending).toEqual({ kind: "gone" });
    });
});

describe("InstallmentActions.advance", () => {
    it("por cantidad envía {count} y avisa con el importe del movimiento", async () => {
        const { actions, http, messages } = setup();
        const pending = actions.advance(purchase(), { count: 2 });
        const req = http.expectOne(`${URL}/adelantar`);
        expect(req.request.body).toEqual({ count: 2 });
        const updated = advancedPurchase();
        req.flush(paymentResult(updated, 100_000));
        expect(await pending).toEqual({ kind: "ok", purchase: updated });
        expect(messages()).toEqual(["Se adelantaron 2 mensualidades: $1,000.00."]);
    });

    it("por monto envía {amountInCents} y avisa", async () => {
        const { actions, http, messages } = setup();
        const pending = actions.advance(purchase(), { amountInCents: 60_000 });
        const req = http.expectOne(`${URL}/adelantar`);
        expect(req.request.body).toEqual({ amountInCents: 60_000 });
        req.flush(paymentResult(advancedPurchase(), 60_000));
        await pending;
        expect(messages()).toEqual(["Se adelantó $600.00."]);
    });

    it("409 con la compra activa vuelve a pedirla y devuelve el mensaje con las que quedan", async () => {
        const { actions, http } = setup();
        const pending = actions.advance(purchase(), { count: 6 });
        const err = fail(409, "conflict");
        http.expectOne(`${URL}/adelantar`).flush(err.body, err.init);
        await flushAsync();
        const fresh = advancedPurchase();
        http.expectOne({ method: "GET", url: URL }).flush(fresh);
        expect(await pending).toEqual({
            kind: "conflict",
            purchase: fresh,
            message: "Ya no puedes adelantar tanto: quedan 2 mensualidades por cargar.",
        });
    });

    it("409 con la compra inactiva avisa y no deja mensaje en el panel", async () => {
        const { actions, http, messages } = setup();
        const pending = actions.advance(purchase(), { count: 1 });
        const err = fail(409, "conflict");
        http.expectOne(`${URL}/adelantar`).flush(err.body, err.init);
        await flushAsync();
        http.expectOne({ method: "GET", url: URL }).flush(cancelledPurchase());
        expect(await pending).toMatchObject({ kind: "conflict", message: null });
        expect(messages()).toEqual(["Esta compra ya no está activa."]);
    });

    it.each([
        ["count", "Must be at least 1 value.", "count", "Elige un número entero de mensualidades, de 1 en adelante."],
        [
            "amountInCents",
            "Must be at least 1 value.",
            "amountInCents",
            "Escribe un monto mayor que cero, por ejemplo 1,250.50.",
        ],
    ])("400 con details en %s se traduce al campo", async (field, message, key, text) => {
        const { actions, http } = setup();
        const pending = actions.advance(purchase(), { count: 0 });
        http.expectOne(`${URL}/adelantar`).flush(
            { error: { code: "invalid_request", message: "x", details: [{ field, message }] } },
            { status: 400, statusText: "e" },
        );
        expect(await pending).toEqual({ kind: "invalid", fields: { [key]: text }, general: null });
    });

    it("400 sin details deja el aviso general", async () => {
        const { actions, http } = setup();
        const pending = actions.advance(purchase(), { count: 1 });
        const err = fail(400, "invalid_request");
        http.expectOne(`${URL}/adelantar`).flush(err.body, err.init);
        expect(await pending).toEqual({
            kind: "invalid",
            fields: {},
            general: "Revisa los datos e inténtalo de nuevo.",
        });
    });

    it("404, 403 y red devuelven el resultado correspondiente", async () => {
        const { actions, http, messages } = setup();
        const gone = actions.advance(purchase(), { count: 1 });
        const notFound = fail(404, "not_found");
        http.expectOne(`${URL}/adelantar`).flush(notFound.body, notFound.init);
        expect(await gone).toEqual({ kind: "gone" });
        const denied = actions.advance(purchase(), { count: 1 });
        const forbidden = fail(403, "forbidden");
        http.expectOne(`${URL}/adelantar`).flush(forbidden.body, forbidden.init);
        expect(await denied).toEqual({ kind: "error", message: "No tienes permiso para hacer esto." });
        const down = actions.advance(purchase(), { count: 1 });
        http.expectOne(`${URL}/adelantar`).error(new ProgressEvent("error"));
        expect(await down).toMatchObject({ kind: "error" });
        expect(messages()).toContain("Esta compra ya no existe.");
    });

    it("un solo POST en vuelo por compra", async () => {
        const { actions, http } = setup();
        const first = actions.advance(purchase(), { count: 1 });
        const second = await actions.advance(purchase(), { count: 1 });
        expect(second.kind).toBe("error");
        http.expectOne(`${URL}/adelantar`).flush(paymentResult(advancedPurchase(), 50_000));
        await first;
    });
});
