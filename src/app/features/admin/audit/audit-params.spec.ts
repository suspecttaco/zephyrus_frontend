import { convertToParamMap, type Params } from "@angular/router";
import { EMPTY_FILTERS, clampPage, hasActiveFilters, parseAuditParams, serializeAuditParams } from "./audit-params";

const UUID = "11111111-1111-4111-8111-111111111103";
const parse = (params: Params) => parseAuditParams(convertToParamMap(params));

describe("parámetros de la bitácora", () => {
    it("sin parámetros es el estado vacío", () => {
        expect(parse({})).toEqual(EMPTY_FILTERS);
        expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
    });

    it("acepta cada filtro válido", () => {
        expect(
            parse({
                actor: UUID,
                accion: "user.role_changed",
                entidad: "user",
                entidadId: UUID,
                resultado: "denied",
                periodo: "rango",
                desde: "2026-12-01",
                hasta: "2026-12-10",
                orden: "antiguas",
                pagina: "4",
            }),
        ).toEqual({
            actor: UUID,
            action: "user.role_changed",
            entity: "user",
            entityId: UUID,
            outcome: "denied",
            period: "rango",
            from: "2026-12-01",
            to: "2026-12-10",
            order: "antiguas",
            page: 4,
        });
    });

    it.each([
        ["actor", "no-es-uuid"],
        ["entidadId", "123"],
        ["accion", "expense.exploded"],
        ["entidad", "planeta"],
        ["resultado", "casi"],
        ["periodo", "ayer"],
        ["orden", "raro"],
        ["pagina", "0"],
    ])("normaliza %s=%s al valor por omisión", (name, value) => {
        expect(parse({ [name]: value })).toEqual(EMPTY_FILTERS);
    });

    it("las fechas solo cuentan con periodo=rango y deben ser civiles válidas", () => {
        expect(parse({ desde: "2026-12-01" }).from).toBe("");
        expect(parse({ periodo: "7d", desde: "2026-12-01", hasta: "2026-12-02" })).toMatchObject({
            period: "7d",
            from: "",
            to: "",
        });
        expect(parse({ periodo: "rango", desde: "2026-02-30", hasta: "ayer" })).toMatchObject({
            period: "rango",
            from: "",
            to: "",
        });
    });

    it("conserva fechas desordenadas: la pantalla muestra el error y no pide", () => {
        expect(parse({ periodo: "rango", desde: "2026-12-10", hasta: "2026-12-01" })).toMatchObject({
            from: "2026-12-10",
            to: "2026-12-01",
        });
    });

    it("serializa solo lo activo y deja fuera las fechas sin rango", () => {
        expect(serializeAuditParams(EMPTY_FILTERS)).toEqual({
            actor: null,
            accion: null,
            entidad: null,
            entidadId: null,
            resultado: null,
            periodo: null,
            desde: null,
            hasta: null,
            orden: null,
            pagina: null,
        });
        expect(
            serializeAuditParams({ ...EMPTY_FILTERS, period: "30d", from: "2026-12-01", order: "antiguas", page: 2 }),
        ).toMatchObject({ periodo: "30d", desde: null, orden: "antiguas", pagina: "2" });
        expect(serializeAuditParams({ ...EMPTY_FILTERS, period: "rango", from: "2026-12-01", to: "" })).toMatchObject({
            periodo: "rango",
            desde: "2026-12-01",
            hasta: null,
        });
    });

    it("hasActiveFilters ignora el orden y la página", () => {
        expect(hasActiveFilters({ ...EMPTY_FILTERS, order: "antiguas", page: 3 })).toBe(false);
        expect(hasActiveFilters({ ...EMPTY_FILTERS, outcome: "failure" })).toBe(true);
        expect(hasActiveFilters({ ...EMPTY_FILTERS, entityId: UUID })).toBe(true);
        expect(hasActiveFilters({ ...EMPTY_FILTERS, period: "hoy" })).toBe(true);
    });

    it("clampPage lleva a la última página existente", () => {
        expect(clampPage(9, 2)).toBe(2);
        expect(clampPage(1, 0)).toBe(1);
    });
});
