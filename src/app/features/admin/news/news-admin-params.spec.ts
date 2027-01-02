import { convertToParamMap } from "@angular/router";
import { parseNewsAdminParams, serializeNewsAdminParams } from "./news-admin-params";

const parse = (query: Record<string, string>) => parseNewsAdminParams(convertToParamMap(query));

describe("parámetros de la gestión de novedades (R11)", () => {
    it("lee estado, orden y página", () => {
        expect(parse({ estado: "PUBLISHED", orden: "antiguas", pagina: "3" })).toEqual({
            status: "PUBLISHED",
            order: "antiguas",
            page: 3,
        });
    });

    it.each([{}, { estado: "OTRO", orden: "nada", pagina: "0" }, { pagina: "abc" }])(
        "con %j usa los valores por defecto",
        (query) => {
            expect(parse(query as Record<string, string>)).toEqual({ status: null, order: "recientes", page: 1 });
        },
    );

    it("solo escribe en la URL lo que no es el valor por defecto", () => {
        expect(serializeNewsAdminParams({ status: null, order: "recientes", page: 1 })).toEqual({
            estado: null,
            orden: null,
            pagina: null,
        });
        expect(serializeNewsAdminParams({ status: "DRAFT", order: "antiguas", page: 2 })).toEqual({
            estado: "DRAFT",
            orden: "antiguas",
            pagina: "2",
        });
    });
});
