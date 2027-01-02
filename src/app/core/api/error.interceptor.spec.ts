import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from "@angular/common/http";
import type { HttpInterceptorFn } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { catchError, firstValueFrom, of, throwError } from "rxjs";
import { ApiError } from "./api-error";
import { errorInterceptor, toApiError } from "./error.interceptor";

function httpError(status: number, body: unknown, headers: Record<string, string> = {}): HttpErrorResponse {
    return new HttpErrorResponse({ status, error: body, headers: new Headers(headers) as never, url: "/x" });
}

function backendBody(code: string, details?: unknown) {
    return { error: { code, message: "English message", ...(details ? { details } : {}) } };
}

describe("toApiError", () => {
    it("copia code, message y details de un 400", () => {
        const details = [{ field: "email", message: "The value is invalid." }];
        const error = toApiError(httpError(400, backendBody("invalid_request", details), { "X-Request-Id": "r-1" }));
        expect(error).toBeInstanceOf(ApiError);
        expect([error.status, error.code, error.message]).toEqual([400, "invalid_request", "English message"]);
        expect(error.details).toEqual(details);
        expect(error.requestId).toBe("r-1");
        expect(error.retryAfterSeconds).toBeNull();
    });

    it.each([
        [401, "unauthorized"],
        [403, "forbidden"],
        [404, "not_found"],
        [409, "conflict"],
        [422, "unprocessable_entity"],
        [500, "internal_server_error"],
        [503, "service_unavailable"],
    ])("convierte un %i con code %s", (status, code) => {
        const error = toApiError(httpError(status, backendBody(code)));
        expect([error.status, error.code]).toEqual([status, code]);
        expect(error.details).toEqual([]);
        expect(error.requestId).toBeNull();
    });

    it("lee Retry-After entero en un 429", () => {
        const error = toApiError(httpError(429, backendBody("too_many_requests"), { "Retry-After": "45" }));
        expect([error.code, error.retryAfterSeconds]).toEqual(["too_many_requests", 45]);
    });

    it.each(["abc", "-3", "0", "1.5", ""])("ignora Retry-After no entero positivo (%j)", (value) => {
        const error = toApiError(httpError(429, backendBody("too_many_requests"), { "Retry-After": value }));
        expect(error.retryAfterSeconds).toBeNull();
    });

    it("status 0 es network_error", () => {
        const error = toApiError(httpError(0, new ProgressEvent("error")));
        expect([error.status, error.code]).toEqual([0, "network_error"]);
    });

    it("un cuerpo HTML es unexpected_error con el status real", () => {
        const error = toApiError(httpError(502, "<html>Bad gateway</html>"));
        expect([error.status, error.code]).toEqual([502, "unexpected_error"]);
    });

    it("un code desconocido es unexpected_error", () => {
        const error = toApiError(httpError(400, { error: { code: "desconocido" } }));
        expect([error.status, error.code]).toEqual([400, "unexpected_error"]);
    });

    it("descarta details mal formados", () => {
        const error = toApiError(
            httpError(400, backendBody("invalid_request", [{ field: "a" }, 3, { field: "b", message: "m" }])),
        );
        expect(error.details).toEqual([{ field: "b", message: "m" }]);
    });

    it.each([
        [0, true],
        [150000, true],
        [-1, false],
        [1.5, false],
        ["10", false],
        [null, false],
        [9007199254740992, false],
        [Number.NaN, false],
    ])("availableInCents %j (conservado: %s) sin perder field ni message", (value, kept) => {
        const error = toApiError(
            httpError(
                409,
                backendBody("insufficient_funds", [{ field: "amountInCents", message: "m", availableInCents: value }]),
            ),
        );
        expect(error.code).toBe("insufficient_funds");
        expect(error.details).toEqual([
            kept
                ? { field: "amountInCents", message: "m", availableInCents: value }
                : { field: "amountInCents", message: "m" },
        ]);
        expect(Object.hasOwn(error.details[0], "availableInCents")).toBe(kept);
    });

    it.each([
        "split_mismatch",
        "unknown_category",
        "not_a_member",
        "group_deleted",
        "unknown_shopping_list",
        "split_required",
        "share_below_minimum",
    ])("conserva la reason %s con su field y su message", (reason) => {
        const error = toApiError(
            httpError(
                422,
                backendBody("unprocessable_entity", [{ field: "split", reason, message: "English message." }]),
            ),
        );
        expect(error.details).toEqual([{ field: "split", reason, message: "English message." }]);
    });

    it.each([
        "token_invalid_or_expired",
        "current_password_required",
        "current_password_incorrect",
        "email_code_unavailable",
        "password_required_to_unlink",
    ])("conserva la causa de cuenta %s", (reason) => {
        const error = toApiError(
            httpError(422, backendBody("unprocessable_entity", [{ field: "token", reason, message: "m" }])),
        );
        expect(error.details[0]?.reason).toBe(reason);
    });

    it("conserva el código invitation_not_available", () => {
        const error = toApiError(httpError(404, backendBody("invitation_not_available")));
        expect(error.code).toBe("invitation_not_available");
        expect(error.status).toBe(404);
    });

    it.each(["debts_changed", "nothing_to_collect", "amount_exceeds_balance", "too_many_debts"])(
        "conserva el motivo del cobro agrupado %s",
        (reason) => {
            const error = toApiError(
                httpError(409, backendBody("conflict", [{ field: "snapshot", reason, message: "m" }])),
            );
            expect(error.details[0]?.reason).toBe(reason);
        },
    );

    it.each(["date_taken", "published", "announce_locked"])("conserva el motivo de novedades %s", (reason) => {
        const error = toApiError(httpError(409, backendBody("conflict", [{ field: "date", reason, message: "m" }])));
        expect(error.details[0]?.reason).toBe(reason);
    });

    it.each([["desconocida"], [7], [null], [{}], [""]])("omite la reason %j sin perder el detalle", (reason) => {
        const error = toApiError(
            httpError(
                422,
                backendBody("unprocessable_entity", [{ field: "split", reason, message: "English message." }]),
            ),
        );
        expect(error.details).toEqual([{ field: "split", message: "English message." }]);
        expect(Object.hasOwn(error.details[0], "reason")).toBe(false);
    });

    it("un 409 de fondos sin details o con details que no es lista no inventa el importe", () => {
        expect(toApiError(httpError(409, backendBody("credit_limit_exceeded"))).details).toEqual([]);
        expect(toApiError(httpError(409, backendBody("credit_limit_exceeded", { field: "a" }))).details).toEqual([]);
    });

    it("no envuelve un ApiError ya construido", () => {
        const original = new ApiError(401, "unauthorized", "x");
        expect(toApiError(original)).toBe(original);
    });

    it("un error que no es HTTP es unexpected_error", () => {
        expect(toApiError(new TypeError("boom")).code).toBe("unexpected_error");
    });
});

describe("errorInterceptor", () => {
    it("un interceptor registrado antes recibe ApiError 401 (contrato de sesión)", async () => {
        let received: unknown;
        const authLike: HttpInterceptorFn = (req, next) =>
            next(req).pipe(
                catchError((error: unknown) => {
                    received = error;
                    return throwError(() => error);
                }),
            );
        TestBed.configureTestingModule({
            providers: [provideHttpClient(withInterceptors([authLike, errorInterceptor])), provideHttpClientTesting()],
        });
        const result = firstValueFrom(TestBed.inject(HttpClient).get("/api/v1/auth/me")).catch((e: unknown) => e);
        TestBed.inject(HttpTestingController)
            .expectOne("/api/v1/auth/me")
            .flush(backendBody("unauthorized"), { status: 401, statusText: "Unauthorized" });
        const error = await result;
        expect(received).toBeInstanceOf(ApiError);
        expect(error).toBe(received);
        expect((received as ApiError).status).toBe(401);
        expect((received as ApiError).code).toBe("unauthorized");
    });

    it("lee X-Request-Id y Retry-After de la respuesta", async () => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
        });
        const result = firstValueFrom(TestBed.inject(HttpClient).get("/x")).catch((e: unknown) => e);
        TestBed.inject(HttpTestingController)
            .expectOne("/x")
            .flush(backendBody("too_many_requests"), {
                status: 429,
                statusText: "Too Many",
                headers: { "X-Request-Id": "abc", "Retry-After": "45" },
            });
        const error = (await result) as ApiError;
        expect([error.requestId, error.retryAfterSeconds]).toEqual(["abc", 45]);
    });

    it("una petición exitosa no se toca", async () => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
        });
        const result = firstValueFrom(TestBed.inject(HttpClient).get("/ok"));
        TestBed.inject(HttpTestingController).expectOne("/ok").flush({ ok: true });
        expect(await result).toEqual({ ok: true });
    });
});

describe("errorInterceptor con cuerpo Blob", () => {
    function setupBlob() {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
        });
        return { http: TestBed.inject(HttpClient), controller: TestBed.inject(HttpTestingController) };
    }

    async function failWith(blob: Blob, status: number, headers: Record<string, string> = {}): Promise<unknown> {
        const { http, controller } = setupBlob();
        const result = firstValueFrom(
            http.get("/file", { responseType: "blob" }).pipe(catchError((e: unknown) => of(e))),
        );
        controller.expectOne("/file").flush(blob, { status, statusText: "e", headers });
        return result;
    }

    it("lee un cuerpo de error JSON dentro del blob y conserva código, estado y Retry-After", async () => {
        const blob = new Blob([JSON.stringify(backendBody("service_unavailable"))], { type: "application/json" });
        const error = (await failWith(blob, 503, { "Retry-After": "7" })) as ApiError;
        expect(error).toBeInstanceOf(ApiError);
        expect([error.status, error.code, error.retryAfterSeconds]).toEqual([503, "service_unavailable", 7]);
    });

    it("un 422 en blob mantiene su código", async () => {
        const blob = new Blob([JSON.stringify(backendBody("unprocessable_entity"))], { type: "application/json" });
        const error = (await failWith(blob, 422)) as ApiError;
        expect([error.status, error.code]).toEqual([422, "unprocessable_entity"]);
    });

    it("un blob que no es JSON queda como error inesperado con su estado", async () => {
        const error = (await failWith(new Blob(["<html>"], { type: "text/html" }), 502)) as ApiError;
        expect([error.status, error.code]).toEqual([502, "unexpected_error"]);
    });

    it("un blob JSON ilegible queda como error inesperado", async () => {
        const error = (await failWith(new Blob(["{no"], { type: "application/json" }), 500)) as ApiError;
        expect([error.status, error.code]).toEqual([500, "unexpected_error"]);
    });

    it("un error normal sigue su camino sin cambios", async () => {
        const { http, controller } = setupBlob();
        const result = firstValueFrom(http.get("/api").pipe(catchError((e: unknown) => of(e))));
        controller.expectOne("/api").flush(backendBody("conflict"), { status: 409, statusText: "e" });
        const error = (await result) as ApiError;
        expect([error.status, error.code]).toEqual([409, "conflict"]);
    });
});

describe("detalles de un conflicto de categorías (F69 R5, R7)", () => {
    const detailsOf = (details: unknown[]) => toApiError(httpError(409, backendBody("conflict", details))).details;

    it.each(["name_taken", "name_archived", "category_protected", "category_in_use"])(
        "conserva %s con categoryId y count",
        (reason) => {
            const detail = { field: "name", message: "m", reason, categoryId: "abc", count: 2 };
            expect(detailsOf([detail])).toEqual([detail]);
        },
    );

    it.each([
        ["advances_exceed_total", { minimumTotalInCents: 150_000 }],
        ["debts_exceed_total", {}],
        ["amount_below_collected", { debtId: "d1" }],
    ])("conserva el rechazo de edición de compra %s con sus datos", (reason, extra) => {
        const detail = { field: "totalAmountInCents", message: "m", reason, ...extra };
        expect(detailsOf([detail])).toEqual([detail]);
    });

    it("descarta un minimumTotalInCents o un debtId mal formados sin perder el detalle", () => {
        expect(detailsOf([{ field: "debtAmounts", message: "m", minimumTotalInCents: -1, debtId: 7 }])).toEqual([
            { field: "debtAmounts", message: "m" },
        ]);
    });

    it("descarta un categoryId o un count mal formados sin perder el detalle", () => {
        expect(detailsOf([{ field: "name", message: "m", categoryId: 4, count: -1 }])).toEqual([
            { field: "name", message: "m" },
        ]);
    });
});
