import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { ToastService } from "@app/shared";
import { CardPayments } from "./card-payment.service";
import { NOMINA_ID, paymentResult, VISA_ID } from "./cutoff-fixtures";

const URL = `/api/v1/cuentas/${VISA_ID}/pagos`;
const CARD = { id: VISA_ID, name: "Visa" };
const BODY = { sourceAccountId: NOMINA_ID, amountInCents: 50_000 };

function setup() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    const toasts = TestBed.inject(ToastService);
    return {
        payments: TestBed.inject(CardPayments),
        http: TestBed.inject(HttpTestingController),
        messages: () => toasts.toasts().map((toast) => toast.message),
    };
}

const flushAsync = () => new Promise((resolve) => setTimeout(resolve, 0));
const fail = (status: number, code: string, details?: unknown[]) => ({
    body: { error: { code, message: "x", ...(details ? { details } : {}) } },
    init: { status, statusText: "e" },
});

async function send(options: { status: number; code: string; details?: unknown[] }, origin: string | null = "Nomina") {
    const { payments, http, messages } = setup();
    const pending = payments.register(CARD, BODY, origin);
    await flushAsync();
    const err = fail(options.status, options.code, options.details);
    http.expectOne(URL).flush(err.body, err.init);
    return { outcome: await pending, http, messages, payments };
}

describe("CardPayments.register", () => {
    it("201 devuelve el resultado y avisa con las cifras de la respuesta", async () => {
        const { payments, http, messages } = setup();
        const pending = payments.register(CARD, BODY, "Nomina");
        await flushAsync();
        const req = http.expectOne(URL);
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual(BODY);
        const result = paymentResult();
        req.flush(result);
        expect(await pending).toEqual({ kind: "ok", result });
        expect(messages()).toEqual(["Pago de $500.00 registrado. Deuda cargada de «Visa»: $700.00."]);
        expect(payments.isBusy(VISA_ID)).toBe(false);
    });

    it("un saldo a favor tras el pago se avisa como $0.00 de deuda", async () => {
        const { payments, http, messages } = setup();
        const pending = payments.register(CARD, BODY, "Nomina");
        await flushAsync();
        http.expectOne(URL).flush(paymentResult({ balanceInCents: -2_000, balanceInFavorInCents: 2_000 }));
        await pending;
        expect(messages()[0]).toContain("Deuda cargada de «Visa»: $0.00.");
    });

    it("dos llamadas seguidas envían un solo POST", async () => {
        const { payments, http } = setup();
        const first = payments.register(CARD, BODY, "Nomina");
        const second = await payments.register(CARD, BODY, "Nomina");
        expect(second).toEqual({ kind: "busy" });
        expect(payments.isBusy(VISA_ID)).toBe(true);
        await flushAsync();
        http.expectOne(URL).flush(paymentResult());
        await first;
        http.expectNone(URL);
    });

    it("insufficient_funds trae el aviso con «Disponible» y el campo Monto", async () => {
        const { outcome } = await send({
            status: 409,
            code: "insufficient_funds",
            details: [{ field: "amountInCents", message: "Insufficient funds.", availableInCents: 450_000 }],
        });
        expect(outcome).toEqual({
            kind: "funds",
            notice: "Saldo insuficiente en «Nomina». Disponible: $4,500.00.",
            field: "El monto es mayor que el saldo disponible.",
            availableInCents: 450_000,
        });
    });

    it("insufficient_funds sin details no inventa el disponible", async () => {
        const { outcome } = await send({ status: 409, code: "insufficient_funds" });
        expect(outcome).toMatchObject({
            kind: "funds",
            notice: "Saldo insuficiente en «Nomina».",
            availableInCents: null,
        });
    });

    it("conflict se distingue por el código, sin details", async () => {
        const { outcome } = await send({ status: 409, code: "conflict" });
        expect(outcome).toEqual({ kind: "conflict" });
    });

    it("404 es gone y 403 es forbidden con el texto central", async () => {
        expect((await send({ status: 404, code: "not_found" })).outcome).toEqual({ kind: "gone" });
        const forbidden = (await send({ status: 403, code: "forbidden" })).outcome;
        expect(forbidden).toEqual({ kind: "forbidden", message: "No tienes permiso para hacer esto." });
    });

    it("400 con details devuelve los campos traducidos", async () => {
        const { outcome } = await send({
            status: 400,
            code: "invalid_request",
            details: [
                { field: "date", message: "Invalid format." },
                { field: "amountInCents", message: "Must be at least 1 value." },
            ],
        });
        expect(outcome).toEqual({
            kind: "invalid",
            fields: {
                date: "Escribe una fecha válida.",
                amountInCents: "Escribe un monto mayor que cero, por ejemplo 1,250.50.",
            },
            general: null,
        });
    });

    it("400 con un campo desconocido o sin details cae al aviso general", async () => {
        const unknownField = await send({
            status: 400,
            code: "invalid_request",
            details: [{ field: "extra", message: "Unknown field." }],
        });
        expect(unknownField.outcome).toEqual({
            kind: "invalid",
            fields: {},
            general: "Revisa los datos e inténtalo de nuevo.",
        });
        const bare = await send({ status: 400, code: "invalid_request" });
        expect(bare.outcome).toMatchObject({ kind: "invalid", general: "Revisa los datos e inténtalo de nuevo." });
    });

    it("500 y la red son resultado desconocido", async () => {
        expect((await send({ status: 500, code: "internal_server_error" })).outcome).toEqual({ kind: "unknown" });
        const { payments, http } = setup();
        const pending = payments.register(CARD, BODY, "Nomina");
        await flushAsync();
        http.expectOne(URL).error(new ProgressEvent("error"));
        expect(await pending).toEqual({ kind: "unknown" });
    });

    it("429 es un error con el texto central y no se toma por resultado desconocido", async () => {
        const { outcome } = await send({ status: 429, code: "too_many_requests" });
        expect(outcome.kind).toBe("error");
    });

    it("ninguna rama consulta el tipo de cuenta", async () => {
        const { http } = await send({ status: 409, code: "conflict" });
        http.expectNone((request) => /\/cuentas(\/(?!cortes$)[^/]+)?$/.test(request.url));
    });
});
