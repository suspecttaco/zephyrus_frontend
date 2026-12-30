import { HttpErrorResponse, HttpHeaders } from "@angular/common/http";
import { ApiError, type ApiErrorDetail, type LimitedResource } from "./api-error";
import { toApiError } from "./error.interceptor";
import { describeApiError } from "./error-messages";
import { isLimitRejection, limitRejection } from "./limit-messages";

function reached(resource?: LimitedResource, limit?: number): ApiError {
    const detail: ApiErrorDetail = { field: "limit", message: "server text", resource, limit };
    return new ApiError(409, "limit_reached", "server text", [detail]);
}

const quota = (retry: number | null) => new ApiError(429, "write_quota_exceeded", "server text", [], null, retry);

describe("textos de tope", () => {
    it.each<[LimitedResource, number, string]>([
        ["personal_categories", 15, "Llegaste al máximo de 15 categorías. Quita alguna para crear otra."],
        ["personal_categories_total", 100, "Llegaste al máximo de 100 categorías propias, contando las archivadas."],
        ["household_categories", 15, "El hogar llegó al máximo de 15 categorías. Quita alguna para crear otra."],
        [
            "household_categories_total",
            100,
            "El hogar llegó al máximo de 100 categorías propias, contando las archivadas.",
        ],
        ["accounts", 30, "Llegaste al máximo de 30 cuentas. Elimina una sin uso para crear otra."],
        ["households", 10, "Ya perteneces a 10 hogares, el máximo. Sal de uno para crear o unirte a otro."],
        [
            "installment_purchases",
            100,
            "Llegaste al máximo de 100 compras a plazos activas. Se libera al terminar o cancelar una.",
        ],
        ["household_members", 20, "El hogar llegó al máximo de 20 miembros."],
        [
            "household_invitations",
            10,
            "El hogar llegó al máximo de 10 invitaciones pendientes. Revoca alguna para crear otra.",
        ],
        [
            "budgets",
            100,
            "El hogar llegó al máximo de 100 presupuestos vigentes o futuros. Se libera cuando termina su periodo.",
        ],
        ["shopping_lists", 100, "El hogar llegó al máximo de 100 listas abiertas."],
        ["shopping_list_items", 200, "Esta lista llegó al máximo de 200 productos. Anota el resto en otra lista."],
        ["loans", 100, "El hogar llegó al máximo de 100 préstamos sin liquidar. Se libera al liquidar uno."],
        ["investments", 50, "El hogar llegó al máximo de 50 inversiones activas."],
        ["contacts_active", 200, "Llegaste al máximo de 200 contactos activos. Archiva alguno."],
        [
            "contacts_total",
            1000,
            "Llegaste al máximo de 1000 contactos, contando los archivados. Elimina alguno sin historial.",
        ],
        ["recurring_payments", 100, "Llegaste al máximo de 100 pagos recurrentes. Da de baja alguno para crear otro."],
        ["personal_debts", 500, "Llegaste al máximo de 500 deudas abiertas. Se libera al saldar o anular una."],
        ["household_debts", 200, "El hogar llegó al máximo de 200 deudas abiertas. Se libera al saldar o anular una."],
        [
            "household_debts_per_creditor",
            100,
            "Esa persona llegó al máximo de 100 deudas por cobrar abiertas en este hogar.",
        ],
        ["personal_debt_collections", 200, "Esta deuda llegó al máximo de 200 cobros."],
        ["household_debt_collections", 100, "Esta deuda llegó al máximo de 100 cobros."],
    ])("%s", (resource, limit, text) => {
        expect(describeApiError(reached(resource, limit))).toBe(text);
    });

    it("sin recurso reconocido o sin detalle usa la frase general y nunca el texto del servidor", () => {
        const general = "Llegaste a un límite de la aplicación.";
        expect(describeApiError(reached())).toBe(general);
        expect(describeApiError(new ApiError(409, "limit_reached", "server text"))).toBe(general);
    });

    it.each([
        [59, "Vuelve a intentarlo en 00:59."],
        [5400, "Vuelve a intentarlo en 2 h."],
        [172_800, "Vuelve a intentarlo en 2 días."],
        [null, "Vuelve a intentarlo más tarde."],
    ])("el cupo agotado con espera %s", (retry, tail) => {
        expect(describeApiError(quota(retry))).toBe(
            `Llegaste al máximo de cambios de hoy y no se guardó nada. ${tail}`,
        );
    });

    it("solo reconoce los dos rechazos", () => {
        expect(isLimitRejection(reached("accounts", 30))).toBe(true);
        expect(isLimitRejection(quota(1))).toBe(true);
        expect(isLimitRejection(new ApiError(409, "conflict", "x"))).toBe(false);
        expect(limitRejection(new ApiError(429, "too_many_requests", "x"))).toBeNull();
        expect(limitRejection(new Error("x"))).toBeNull();
    });

    it("el interceptor conserva recurso, tope y motivo válidos y descarta el resto", () => {
        const body = (extra: object) => ({
            error: { code: "limit_reached", message: "m", details: [{ field: "limit", message: "m", ...extra }] },
        });
        const parse = (extra: object) =>
            toApiError(new HttpErrorResponse({ status: 409, error: body(extra), headers: new HttpHeaders() }))
                .details[0];
        expect(parse({ reason: "limit_reached", resource: "accounts", limit: 30 })).toEqual({
            field: "limit",
            message: "m",
            reason: "limit_reached",
            resource: "accounts",
            limit: 30,
        });
        expect(parse({ reason: "otra", resource: "otra", limit: -1 })).toEqual({ field: "limit", message: "m" });
    });
});
