import { convertToParamMap } from "@angular/router";
import { clampPage, parseNotificationParams, serializeNotificationParams } from "./notifications-params";

const parse = (query: Record<string, string>) => parseNotificationParams(convertToParamMap(query));

describe("parseNotificationParams", () => {
    it.each([
        [{}, { state: "todas", page: 1 }],
        [{ estado: "sin-leer" }, { state: "sin-leer", page: 1 }],
        [
            { estado: "leidas", pagina: "3" },
            { state: "leidas", page: 3 },
        ],
        [{ estado: "todas" }, { state: "todas", page: 1 }],
    ])("%j → %j", (query, expected) => {
        expect(parse(query)).toEqual(expected);
    });

    it.each([
        [{ estado: "otro" }, { state: "todas", page: 1 }],
        [{ estado: "" }, { state: "todas", page: 1 }],
        [{ estado: "SIN-LEER" }, { state: "todas", page: 1 }],
        [{ estado: "constructor" }, { state: "todas", page: 1 }],
        [{ pagina: "0" }, { state: "todas", page: 1 }],
        [{ pagina: "-2" }, { state: "todas", page: 1 }],
        [{ pagina: "2.5" }, { state: "todas", page: 1 }],
        [{ pagina: "abc" }, { state: "todas", page: 1 }],
        [{ pagina: "12345" }, { state: "todas", page: 1 }],
    ])("un valor inválido %j se normaliza al valor por omisión", (query, expected) => {
        expect(parse(query)).toEqual(expected);
    });
});

describe("serializeNotificationParams", () => {
    it("deja fuera de la URL lo que vale lo de por omisión", () => {
        expect(serializeNotificationParams({ state: "todas", page: 1 })).toEqual({ estado: null, pagina: null });
        expect(serializeNotificationParams({ state: "sin-leer", page: 2 })).toEqual({
            estado: "sin-leer",
            pagina: "2",
        });
        expect(serializeNotificationParams({ state: "leidas", page: 1 })).toEqual({ estado: "leidas", pagina: null });
    });
});

describe("clampPage", () => {
    it("lleva una página fuera de rango a la última existente", () => {
        expect(clampPage(5, 2)).toBe(2);
        expect(clampPage(2, 2)).toBe(2);
        expect(clampPage(3, 0)).toBe(1);
    });
});
