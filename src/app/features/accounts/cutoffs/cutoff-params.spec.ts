import { clampPage, parseCycleParams, serializeCycleParams } from "./cutoff-params";

const params = (query: string) => new URLSearchParams(query);

describe("parseCycleParams", () => {
    it.each([
        ["", { view: "ciclo", cutOff: "", page: 1, status: "activas" }],
        ["vista=pagos", { view: "pagos", cutOff: "", page: 1, status: "activas" }],
        ["vista=ciclo&corte=2026-11-15&pagina=3", { view: "ciclo", cutOff: "2026-11-15", page: 3, status: "activas" }],
        ["vista=otra", { view: "ciclo", cutOff: "", page: 1, status: "activas" }],
        ["corte=2026-13-45", { view: "ciclo", cutOff: "", page: 1, status: "activas" }],
        ["corte=ayer", { view: "ciclo", cutOff: "", page: 1, status: "activas" }],
        ["pagina=0", { view: "ciclo", cutOff: "", page: 1, status: "activas" }],
        ["pagina=-2", { view: "ciclo", cutOff: "", page: 1, status: "activas" }],
        ["pagina=abc", { view: "ciclo", cutOff: "", page: 1, status: "activas" }],
        ["pagina=12345", { view: "ciclo", cutOff: "", page: 1, status: "activas" }],
    ])("«%s»", (query, expected) => {
        expect(parseCycleParams(params(query))).toEqual(expected);
    });
});

describe("serializeCycleParams", () => {
    it("omite los valores por defecto", () => {
        expect(serializeCycleParams({ view: "ciclo", cutOff: "", page: 1, status: "activas" })).toEqual({
            vista: null,
            corte: null,
            pagina: null,
            estado: null,
        });
    });

    it("escribe vista, corte y página cuando difieren", () => {
        expect(serializeCycleParams({ view: "pagos", cutOff: "2026-11-15", page: 2, status: "activas" })).toEqual({
            vista: "pagos",
            corte: "2026-11-15",
            pagina: "2",
            estado: null,
        });
    });

    it("conserva el filtro de estado de la pestaña de compras a plazos", () => {
        expect(parseCycleParams(params("vista=plazos&estado=terminadas"))).toEqual({
            view: "plazos",
            cutOff: "",
            page: 1,
            status: "terminadas",
        });
        expect(serializeCycleParams({ view: "plazos", cutOff: "", page: 1, status: "terminadas" })).toMatchObject({
            vista: "plazos",
            estado: "terminadas",
        });
    });
});

describe("utilidades", () => {
    it("clampPage lleva la página a la última válida", () => {
        expect(clampPage(99, 3)).toBe(3);
        expect(clampPage(2, 3)).toBe(2);
        expect(clampPage(5, 0)).toBe(1);
    });
});
