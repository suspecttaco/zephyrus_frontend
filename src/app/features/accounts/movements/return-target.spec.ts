import { EMPTY_GLOBAL_FILTERS } from "./all-movements-filters";
import { originParams, returnTarget } from "./return-target";

const A = "11111111-1111-4111-8111-111111111111";

describe("originParams", () => {
    it("el Inicio solo lleva `origen=inicio`", () => {
        expect(originParams("inicio")).toEqual({ origen: "inicio" });
    });

    it("movimientos sin filtros solo lleva `origen=movimientos`", () => {
        expect(originParams("movimientos", EMPTY_GLOBAL_FILTERS)).toEqual({ origen: "movimientos" });
    });

    it("movimientos con filtros los anida en `volver`", () => {
        const params = originParams("movimientos", { ...EMPTY_GLOBAL_FILTERS, type: "EXPENSE", q: "luz", page: 2 });
        expect(params["origen"]).toBe("movimientos");
        expect(new URLSearchParams(params["volver"]).toString()).toBe("tipo=EGRESO&pagina=2&q=luz");
    });
});

describe("returnTarget", () => {
    const of = (query: string) => returnTarget(new URLSearchParams(query));

    it("sin `origen` o con un valor desconocido no hay destino de retorno", () => {
        expect(of("")).toBeNull();
        expect(of("origen=otro")).toBeNull();
        expect(of("origen=https://malo.example")).toBeNull();
    });

    it("`origen=inicio` vuelve a /", () => {
        expect(of("origen=inicio")).toEqual({ path: ["/"], queryParams: {} });
    });

    it("`origen=movimientos` vuelve a /movimientos sin filtros si no vienen", () => {
        expect(of("origen=movimientos")).toEqual({ path: ["/movimientos"], queryParams: {} });
    });

    it("`origen=movimientos` conserva los filtros válidos de `volver` y descarta los demás", () => {
        const volver = new URLSearchParams({ tipo: "EGRESO", q: "luz", pagina: "2", cuentas: A, malo: "1" }).toString();
        expect(of(`origen=movimientos&volver=${encodeURIComponent(volver)}`)).toEqual({
            path: ["/movimientos"],
            queryParams: { tipo: "EGRESO", pagina: "2", cuentas: A, q: "luz" },
        });
    });

    it("los valores inválidos de `volver` se ignoran", () => {
        const volver = new URLSearchParams({ tipo: "XX", desde: "nunca", pagina: "0" }).toString();
        expect(of(`origen=movimientos&volver=${encodeURIComponent(volver)}`)).toEqual({
            path: ["/movimientos"],
            queryParams: {},
        });
    });
});
