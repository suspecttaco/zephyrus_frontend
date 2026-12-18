import { convertToParamMap, type Params } from "@angular/router";
import { SORT_BY, clampPage, defaultDir, parseUsersParams, serializeUsersParams } from "./users-params";

const parse = (params: Params) => parseUsersParams(convertToParamMap(params));

describe("parámetros de la lista de usuarios", () => {
    it.each([
        [{}, { sort: "alta", dir: "desc", page: 1 }],
        [{ orden: "nombre" }, { sort: "nombre", dir: "asc", page: 1 }],
        [
            { orden: "correo", dir: "desc", pagina: "3" },
            { sort: "correo", dir: "desc", page: 3 },
        ],
        [{ dir: "asc" }, { sort: "alta", dir: "asc", page: 1 }],
        [
            { orden: "rol", dir: "arriba", pagina: "0" },
            { sort: "alta", dir: "desc", page: 1 },
        ],
        [
            { orden: "alta", pagina: "abc" },
            { sort: "alta", dir: "desc", page: 1 },
        ],
        [{ pagina: "10000" }, { sort: "alta", dir: "desc", page: 1 }],
        [{ pagina: "-2" }, { sort: "alta", dir: "desc", page: 1 }],
    ])("interpreta %j como %j", (params, expected) => {
        expect(parse(params)).toEqual(expected);
    });

    it("el orden por omisión no se escribe y la dirección solo si difiere de la del orden", () => {
        expect(serializeUsersParams({ sort: "alta", dir: "desc", page: 1 })).toEqual({
            orden: null,
            dir: null,
            pagina: null,
        });
        expect(serializeUsersParams({ sort: "alta", dir: "asc", page: 2 })).toEqual({
            orden: null,
            dir: "asc",
            pagina: "2",
        });
        expect(serializeUsersParams({ sort: "nombre", dir: "asc", page: 1 })).toEqual({
            orden: "nombre",
            dir: null,
            pagina: null,
        });
        expect(serializeUsersParams({ sort: "correo", dir: "desc", page: 1 })).toEqual({
            orden: "correo",
            dir: "desc",
            pagina: null,
        });
    });

    it("la dirección por omisión es descendente para la alta y ascendente para nombre y correo", () => {
        expect(defaultDir("alta")).toBe("desc");
        expect(defaultDir("nombre")).toBe("asc");
        expect(defaultDir("correo")).toBe("asc");
    });

    it("cada orden de la URL corresponde a un sortBy del servidor", () => {
        expect(SORT_BY).toEqual({ alta: "createdAt", nombre: "name", correo: "email" });
    });

    it("clampPage lleva a la última página existente y nunca baja de 1", () => {
        expect(clampPage(5, 3)).toBe(3);
        expect(clampPage(2, 3)).toBe(2);
        expect(clampPage(4, 0)).toBe(1);
    });
});
