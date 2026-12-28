import { convertToParamMap } from "@angular/router";
import { parseSupportParams, serializeSupportParams } from "./support-params";

const parse = (params: Record<string, string>) => parseSupportParams(convertToParamMap(params));

describe("parámetros de soporte (R2)", () => {
    it("lee estado y página y descarta lo desconocido", () => {
        expect(parse({ estado: "SCHEDULED", pagina: "3" })).toEqual({ status: "SCHEDULED", page: 3 });
        expect(parse({ estado: "toString", pagina: "0" })).toEqual({ status: null, page: 1 });
    });

    it("solo escribe lo que no es el valor por defecto", () => {
        expect(serializeSupportParams({ status: null, page: 1 })).toEqual({ estado: null, pagina: null });
        expect(serializeSupportParams({ status: "FAILED", page: 2 })).toEqual({ estado: "FAILED", pagina: "2" });
    });
});
