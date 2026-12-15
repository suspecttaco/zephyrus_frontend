import { ANA_ID } from "@app/core/groups/group-fixtures";
import {
    clampPage,
    hasFilters,
    NO_FILTERS,
    parseMyShareParams,
    serializeMyShareParams,
    type MyShareParams,
} from "./my-share-params";

const from = (query: Record<string, string>) => parseMyShareParams(new URLSearchParams(query));

describe("parseMyShareParams", () => {
    it("sin parámetros → todos y página 1", () => {
        expect(from({})).toEqual(NO_FILTERS);
    });

    it("acepta valores válidos", () => {
        expect(from({ origen: "PAYMENT", direccion: "i_owe", persona: ANA_ID, pagina: "3" })).toEqual({
            origin: "PAYMENT",
            direction: "i_owe",
            counterpartyId: ANA_ID,
            page: 3,
        });
    });

    it.each([
        [{ origen: "payment" }, "origen en minúsculas"],
        [{ origen: "OTRO" }, "origen desconocido"],
        [{ direccion: "both" }, "dirección desconocida"],
        [{ persona: "no-es-uuid" }, "persona que no es UUID"],
        [{ persona: "" }, "persona vacía"],
        [{ pagina: "0" }, "página cero"],
        [{ pagina: "-2" }, "página negativa"],
        [{ pagina: "abc" }, "página no numérica"],
        [{ pagina: "10000" }, "página enorme"],
    ])("normaliza %j (%s)", (query, _label) => {
        expect(from(query)).toEqual(NO_FILTERS);
    });

    it("normaliza el UUID a minúsculas", () => {
        expect(from({ persona: ANA_ID.toUpperCase() }).counterpartyId).toBe(ANA_ID);
    });
});

describe("serializeMyShareParams", () => {
    it("omite lo que es el valor por omisión", () => {
        expect(serializeMyShareParams(NO_FILTERS)).toEqual({
            origen: null,
            direccion: null,
            persona: null,
            pagina: null,
        });
    });

    it("escribe cada filtro y la página mayor que 1", () => {
        const params: MyShareParams = { origin: "LOAN", direction: "owed_to_me", counterpartyId: ANA_ID, page: 2 };
        expect(serializeMyShareParams(params)).toEqual({
            origen: "LOAN",
            direccion: "owed_to_me",
            persona: ANA_ID,
            pagina: "2",
        });
    });

    it("ida y vuelta", () => {
        const params: MyShareParams = { origin: "EXPENSE", direction: "i_owe", counterpartyId: ANA_ID, page: 4 };
        const serial = serializeMyShareParams(params);
        const query = new URLSearchParams(Object.entries(serial).flatMap(([k, v]) => (v === null ? [] : [[k, v]])));
        expect(parseMyShareParams(query)).toEqual(params);
    });
});

describe("hasFilters y clampPage", () => {
    it("la página no cuenta como filtro", () => {
        expect(hasFilters({ ...NO_FILTERS, page: 3 })).toBe(false);
        expect(hasFilters({ ...NO_FILTERS, origin: "LOAN" })).toBe(true);
        expect(hasFilters({ ...NO_FILTERS, direction: "i_owe" })).toBe(true);
        expect(hasFilters({ ...NO_FILTERS, counterpartyId: ANA_ID })).toBe(true);
    });

    it("limita la página al total y a mínimo 1", () => {
        expect(clampPage(5, 2)).toBe(2);
        expect(clampPage(2, 5)).toBe(2);
        expect(clampPage(3, 0)).toBe(1);
    });
});
