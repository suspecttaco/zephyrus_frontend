import { convertToParamMap } from "@angular/router";
import { EMPTY_FEEDBACK_PARAMS, parseFeedbackParams, serializeFeedbackParams } from "./feedback-params";

const parse = (params: Record<string, string>) => parseFeedbackParams(convertToParamMap(params));

describe("parámetros de Comentarios (R16)", () => {
    it("sin parámetros: todo, más recientes, página 1, y no escribe nada en la URL", () => {
        expect(parse({})).toEqual(EMPTY_FEEDBACK_PARAMS);
        expect(serializeFeedbackParams(EMPTY_FEEDBACK_PARAMS)).toEqual({
            estado: null,
            tipo: null,
            orden: null,
            pagina: null,
        });
    });

    it("lee y escribe estado, tipo, orden y página", () => {
        const url = { estado: "READ", tipo: "IDEA", orden: "antiguos", pagina: "3" };
        expect(parse(url)).toEqual({ status: "READ", type: "IDEA", order: "antiguos", page: 3 });
        expect(serializeFeedbackParams(parse(url))).toEqual(url);
    });

    it.each([
        { estado: "new" },
        { estado: "constructor" },
        { tipo: "toString" },
        { orden: "nuevos" },
        { pagina: "0" },
        { pagina: "abc" },
    ] as Record<string, string>[])("ignora el valor desconocido %j", (params) => {
        expect(parse(params)).toEqual(EMPTY_FEEDBACK_PARAMS);
    });
});
