import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { ConfirmDialogService, ModalOutcome, ToastService, type ModalEvent } from "@app/shared";
import {
    confirmation,
    confirmedOccurrence,
    INTERNET_ID,
    MOVEMENT_ID,
    occurrence,
    occurrencePage,
    VISA_ID,
} from "./recurring-fixtures";
import { RecurringPayments } from "./recurring-payments.service";

const BASE = "/api/v1";
const CONFIRM_URL = `${BASE}/pagos-recurrentes/${INTERNET_ID}/confirmaciones`;
const PAYMENT = { id: INTERNET_ID, name: "Internet" };
const BODY = { occurrenceDate: "2026-12-12", postedDate: "2026-12-16", amountInCents: 59_900 };
const MOVEMENT_URL = `${BASE}/accounts/${VISA_ID}/movements/${MOVEMENT_ID}`;

function setup(accepted = true) {
    TestBed.resetTestingModule();
    const confirm = vi.fn(() => Promise.resolve(accepted));
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    const toasts = TestBed.inject(ToastService);
    return {
        service: TestBed.inject(RecurringPayments),
        http: TestBed.inject(HttpTestingController),
        dialog: confirm,
        messages: () => toasts.toasts().map((toast) => toast.message),
        events: () => {
            const seen: ModalEvent[] = [];
            TestBed.inject(ModalOutcome).events.subscribe((event) => seen.push(event));
            return seen;
        },
    };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const failure = (status: number, code: string, details?: unknown[]) => ({
    body: { error: { code, message: "x", ...(details ? { details } : {}) } },
    init: { status, statusText: "e" },
});

async function confirmWith(
    options: { status: number; code: string; details?: unknown[] },
    name: string | null = "Visa",
) {
    const { service, http, messages } = setup();
    const pending = service.confirm(PAYMENT, BODY, name);
    await tick();
    const err = failure(options.status, options.code, options.details);
    http.expectOne(CONFIRM_URL).flush(err.body, err.init);
    return { outcome: await pending, http, messages, service };
}

describe("RecurringPayments.confirm", () => {
    it("201 devuelve la confirmación y no avisa: el aviso lo da el modal de confirmar", async () => {
        const { service, http, messages } = setup();
        const pending = service.confirm(PAYMENT, BODY, "Visa");
        await tick();
        const req = http.expectOne(CONFIRM_URL);
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual(BODY);
        const result = confirmation();
        req.flush(result);
        expect(await pending).toEqual({ kind: "ok", confirmation: result });
        expect(messages()).toEqual([]);
        expect(service.isConfirming(INTERNET_ID, "2026-12-12")).toBe(false);
    });

    it("dos llamadas seguidas con la misma clave envían un solo POST y con otra fecha, dos", async () => {
        const { service, http } = setup();
        const first = service.confirm(PAYMENT, BODY, "Visa");
        expect(await service.confirm(PAYMENT, BODY, "Visa")).toEqual({ kind: "busy" });
        expect(service.isConfirming(INTERNET_ID, "2026-12-12")).toBe(true);
        const other = service.confirm(PAYMENT, { ...BODY, occurrenceDate: "2027-01-12" }, "Visa");
        await tick();
        const requests = http.match(CONFIRM_URL);
        expect(requests).toHaveLength(2);
        requests[0].flush(confirmation());
        requests[1].flush(confirmation());
        await Promise.all([first, other]);
    });

    it("insufficient_funds con availableInCents trae el aviso con el disponible y el campo Monto", async () => {
        const { outcome } = await confirmWith({
            status: 409,
            code: "insufficient_funds",
            details: [{ field: "amountInCents", message: "Insufficient funds.", availableInCents: 0 }],
        });
        expect(outcome).toMatchObject({
            kind: "funds",
            notice: "Saldo insuficiente en «Visa». Disponible: $0.00.",
            field: "El monto es mayor que el saldo disponible.",
            availableInCents: 0,
        });
    });

    it("insufficient_funds sin details no inventa el disponible", async () => {
        const { outcome } = await confirmWith({ status: 409, code: "insufficient_funds" });
        expect(outcome).toMatchObject({
            kind: "funds",
            notice: "Saldo insuficiente en «Visa».",
            availableInCents: null,
        });
    });

    it("credit_limit_exceeded se decide por el code, sin consultar el tipo de cuenta", async () => {
        const { outcome } = await confirmWith({
            status: 409,
            code: "credit_limit_exceeded",
            details: [{ field: "amountInCents", message: "Credit limit exceeded.", availableInCents: 1_940_100 }],
        });
        expect(outcome).toMatchObject({
            kind: "funds",
            availableInCents: 1_940_100,
            field: "El monto es mayor que el crédito disponible.",
        });
        expect((outcome as { notice: string }).notice).toContain("$19,401.00");
    });

    it("conflict sin details es «conflict»", async () => {
        expect((await confirmWith({ status: 409, code: "conflict" })).outcome).toEqual({ kind: "conflict" });
    });

    it("404 es «gone»", async () => {
        expect((await confirmWith({ status: 404, code: "not_found" })).outcome).toEqual({ kind: "gone" });
    });

    it("400 con details va por campo con el texto traducido", async () => {
        const { outcome } = await confirmWith({
            status: 400,
            code: "invalid_request",
            details: [
                { field: "amountInCents", message: "Must be at least 1 value." },
                { field: "paidAt", message: "Invalid format." },
                { field: "description", message: "Must be at least 1 characters." },
            ],
        });
        expect(outcome).toEqual({
            kind: "invalid",
            fields: {
                amountInCents: "Escribe un monto mayor que cero, por ejemplo 599.00.",
                paidAt: "Escribe una fecha válida.",
                description: "La descripción no puede estar vacía.",
            },
            general: null,
        });
    });

    it("400 sin details se atribuye a la fecha de asiento", async () => {
        const { outcome } = await confirmWith({ status: 400, code: "invalid_request" });
        expect(outcome).toEqual({
            kind: "invalid",
            fields: {
                postedDate: "La fecha de asiento no puede ser anterior a la de pago ni pasar de 30 días después.",
            },
            general: null,
        });
    });

    it("un campo desconocido en details da el aviso general", async () => {
        const { outcome } = await confirmWith({
            status: 400,
            code: "invalid_request",
            details: [{ field: "otra", message: "Unknown field." }],
        });
        expect(outcome).toMatchObject({ kind: "invalid", general: "Revisa los datos marcados e inténtalo de nuevo." });
    });

    it("403 muestra el mensaje central", async () => {
        const { outcome } = await confirmWith({ status: 403, code: "forbidden" });
        expect(outcome).toEqual({ kind: "forbidden", message: "No tienes permiso para hacer esto." });
    });

    it("429 es un error con el mensaje central y no un resultado desconocido", async () => {
        const { outcome } = await confirmWith({ status: 429, code: "too_many_requests" });
        expect(outcome.kind).toBe("error");
    });

    it("500 y la caída de red dejan el resultado desconocido y no reintentan", async () => {
        const server = await confirmWith({ status: 500, code: "unexpected_error" });
        expect(server.outcome).toEqual({ kind: "unknown" });
        server.http.expectNone(CONFIRM_URL);

        const { service, http } = setup();
        const pending = service.confirm(PAYMENT, BODY, "Visa");
        await tick();
        http.expectOne(CONFIRM_URL).error(new ProgressEvent("error"));
        expect(await pending).toEqual({ kind: "unknown" });
        http.expectNone(CONFIRM_URL);
    });
});

describe("RecurringPayments.resolveUnknown", () => {
    it("pide solo el día de la ocurrencia y, si está confirmada con asiento, la devuelve", async () => {
        const { service, http } = setup();
        const pending = service.resolveUnknown(INTERNET_ID, "2026-12-12");
        await tick();
        const req = http.expectOne((r) => r.url === `${BASE}/pagos-recurrentes/ocurrencias`);
        expect(req.request.params.get("from")).toBe("2026-12-12");
        expect(req.request.params.get("to")).toBe("2026-12-13");
        expect(req.request.params.get("paymentId")).toBe(INTERNET_ID);
        const confirmed = confirmedOccurrence();
        req.flush(occurrencePage([confirmed]));
        expect(await pending).toEqual({ kind: "confirmed", occurrence: confirmed });
    });

    it("si la ocurrencia sigue sin confirmar, o la consulta falla, no está confirmada", async () => {
        const first = setup();
        const pending = first.service.resolveUnknown(INTERNET_ID, "2026-12-12");
        await tick();
        first.http
            .expectOne((r) => r.url === `${BASE}/pagos-recurrentes/ocurrencias`)
            .flush(occurrencePage([occurrence({ date: "2026-12-12", status: "OVERDUE" })]));
        expect(await pending).toEqual({ kind: "not-confirmed" });

        const second = setup();
        const failed = second.service.resolveUnknown(INTERNET_ID, "2026-12-12");
        await tick();
        second.http
            .expectOne((r) => r.url === `${BASE}/pagos-recurrentes/ocurrencias`)
            .flush(failure(500, "unexpected_error").body, failure(500, "x").init);
        expect(await failed).toEqual({ kind: "not-confirmed" });
    });
});

describe("RecurringPayments.remove", () => {
    it("cancelar el diálogo no envía nada", async () => {
        const { service, http, dialog } = setup(false);
        expect(await service.remove(PAYMENT)).toEqual({ kind: "kept" });
        expect(dialog).toHaveBeenCalledWith(
            expect.objectContaining({
                title: "¿Dar de baja “Internet”?",
                message:
                    "Dejará de aparecer en tus próximos pagos. Los pagos que ya confirmaste se conservan en tus movimientos.",
                destructive: true,
            }),
        );
        http.expectNone(`${BASE}/pagos-recurrentes/${INTERNET_ID}`);
    });

    it("aceptar envía un solo DELETE y 204 avisa y emite recurring-removed", async () => {
        const { service, http, messages, events } = setup();
        const seen = events();
        const first = service.remove(PAYMENT);
        const second = service.remove(PAYMENT);
        await tick();
        const req = http.expectOne(`${BASE}/pagos-recurrentes/${INTERNET_ID}`);
        expect(req.request.method).toBe("DELETE");
        req.flush(null, { status: 204, statusText: "No Content" });
        expect(await first).toEqual({ kind: "removed" });
        expect(await second).toEqual({ kind: "kept" });
        expect(messages()).toEqual(["Pago recurrente dado de baja"]);
        expect(seen).toEqual([{ type: "recurring-removed", id: INTERNET_ID }]);
    });

    it("404 se trata como éxito con el aviso «El pago ya no existía» y emite recurring-removed", async () => {
        const { service, http, messages, events } = setup();
        const seen = events();
        const pending = service.remove(PAYMENT);
        await tick();
        const err = failure(404, "not_found");
        http.expectOne(`${BASE}/pagos-recurrentes/${INTERNET_ID}`).flush(err.body, err.init);
        expect(await pending).toEqual({ kind: "gone" });
        expect(messages()).toEqual(["El pago ya no existía"]);
        expect(seen).toEqual([{ type: "recurring-removed", id: INTERNET_ID }]);
    });

    it("500 conserva el pago y avisa con el mensaje central", async () => {
        const { service, http, messages } = setup();
        const pending = service.remove(PAYMENT);
        await tick();
        const err = failure(500, "unexpected_error");
        http.expectOne(`${BASE}/pagos-recurrentes/${INTERNET_ID}`).flush(err.body, err.init);
        const outcome = await pending;
        expect(outcome.kind).toBe("error");
        expect(messages()).toHaveLength(1);
    });
});

describe("RecurringPayments.fixPosting", () => {
    const movement = confirmation().movement;

    it("lee el movimiento y envía el cuerpo completo con la fecha tal cual y solo postedDate nuevo", async () => {
        const { service, http, messages } = setup();
        const pending = service.fixPosting(VISA_ID, MOVEMENT_ID, "2026-12-12", "2026-12-12");
        await tick();
        http.expectOne(MOVEMENT_URL).flush(movement);
        await tick();
        const put = http.expectOne(MOVEMENT_URL);
        expect(put.request.method).toBe("PUT");
        expect(put.request.body).toEqual({
            type: "EXPENSE",
            amountInCents: 59_900,
            accountId: VISA_ID,
            description: "Internet",
            date: "2026-12-12T18:00:00.000Z",
            category: "UTILITIES",
            postedDate: "2026-12-12",
        });
        put.flush({ ...movement, postedDate: "2026-12-12" });
        expect(await pending).toMatchObject({ kind: "ok" });
        expect(messages()).toEqual(["Fecha de asiento actualizada"]);
    });

    it("un rango inválido ni siquiera consulta", async () => {
        const { service, http } = setup();
        expect(await service.fixPosting(VISA_ID, MOVEMENT_ID, "2026-12-12", "2026-12-11")).toMatchObject({
            kind: "invalid",
        });
        http.expectNone(MOVEMENT_URL);
    });

    it("400 sin details del PUT es un error de la fecha de asiento", async () => {
        const { service, http } = setup();
        const pending = service.fixPosting(VISA_ID, MOVEMENT_ID, "2026-12-12", "2027-01-11");
        await tick();
        http.expectOne(MOVEMENT_URL).flush(movement);
        await tick();
        const err = failure(400, "invalid_request");
        http.expectOne(MOVEMENT_URL).flush(err.body, err.init);
        expect(await pending).toEqual({
            kind: "invalid",
            message: "La fecha de asiento no puede ser anterior a la de pago ni pasar de 30 días después.",
        });
    });

    it("404 del movimiento es «gone»", async () => {
        const { service, http } = setup();
        const pending = service.fixPosting(VISA_ID, MOVEMENT_ID, "2026-12-12", "2026-12-12");
        await tick();
        const err = failure(404, "not_found");
        http.expectOne(MOVEMENT_URL).flush(err.body, err.init);
        expect(await pending).toEqual({ kind: "gone" });
    });

    it("un PUT en vuelo bloquea el segundo", async () => {
        const { service, http } = setup();
        const first = service.fixPosting(VISA_ID, MOVEMENT_ID, "2026-12-12", "2026-12-12");
        expect(await service.fixPosting(VISA_ID, MOVEMENT_ID, "2026-12-12", "2026-12-12")).toEqual({ kind: "busy" });
        await tick();
        http.expectOne(MOVEMENT_URL).flush(movement);
        await tick();
        http.expectOne(MOVEMENT_URL).flush(movement);
        await first;
    });
});
