import { category, householdCategories, householdCategoryId, ownCategoryId } from "./categories-testing";
import {
    filterOptions,
    isArchived,
    isCategoryKey,
    isSelectable,
    matches,
    nameOf,
    resolvedName,
    scopeKey,
    selectOptions,
} from "./category-model";
import { awaitingCategory, keptOptions, knownCategory } from "./category-model";

const ARCHIVED = ownCategoryId(1);
const items = [
    category(householdCategoryId(1), "Alimentos", { base: true }),
    category(ARCHIVED, "Mascotas", { archived: true }),
    category(ownCategoryId(2), "Jardín"),
];

describe("opciones de categoría (F69 R14, R15, R17)", () => {
    it("el alta ofrece solo las activas, en el orden del servidor", () => {
        expect(selectOptions(items)).toEqual([
            { value: householdCategoryId(1), label: "Alimentos" },
            { value: ownCategoryId(2), label: "Jardín" },
        ]);
        expect(isSelectable(items, ARCHIVED)).toBe(false);
    });

    it("al editar un registro con categoría archivada, esa y solo esa se ofrece marcada", () => {
        const two = [...items, category(ownCategoryId(3), "Otra vieja", { archived: true })];
        expect(selectOptions(two, ARCHIVED).map((option) => option.label)).toEqual([
            "Alimentos",
            "Mascotas (archivada)",
            "Jardín",
        ]);
        expect(isSelectable(two, ARCHIVED, ARCHIVED)).toBe(true);
    });

    it("el filtro pone las activas primero y las archivadas al final", () => {
        expect(filterOptions(items).map((option) => option.label)).toEqual([
            "Alimentos",
            "Jardín",
            "Mascotas (archivada)",
        ]);
    });

    it("resuelve nombres también de archivadas y distingue lo desconocido", () => {
        expect(nameOf(items, ARCHIVED)).toBe("Mascotas");
        expect(nameOf(items, "x")).toBeNull();
        expect(isArchived(items, ARCHIVED)).toBe(true);
        expect(isArchived(items, householdCategoryId(1))).toBe(false);
    });
});

describe("búsqueda sin acentos ni mayúsculas (F69 R1, R11)", () => {
    it.each([
        ["Jardín", "jardin", true],
        ["Jardín", "  DÍN ", true],
        ["Educación", "educacion", true],
        ["Niñez", "ninez", false],
        ["Niñez", "niñ", true],
        ["Renta", "alimentos", false],
        ["Renta", "", true],
    ])("«%s» con «%s» es %s", (name, search, expected) => {
        expect(matches(name, search)).toBe(expected);
    });
});

describe("claves y nombres", () => {
    it("la dirección admite códigos personales y uuid", () => {
        expect(isCategoryKey("OTHER")).toBe(true);
        expect(isCategoryKey(ownCategoryId(4))).toBe(true);
        expect(isCategoryKey("otra")).toBe(false);
        expect(isCategoryKey("constructor")).toBe(false);
    });

    it.each([["Unknown"], [""], ["  "], [null], [undefined]])("el nombre %j no se muestra", (name) => {
        expect(resolvedName(name)).toBeNull();
    });

    it("cada ámbito tiene su clave", () => {
        expect(scopeKey({ kind: "personal" })).toBe("personal");
        expect(scopeKey({ kind: "household", groupId: "g1" })).toBe("household:g1");
        expect(householdCategories()).toHaveLength(7);
    });
});

describe("filtro y selector sin lista (F69 R17, R18)", () => {
    const items = householdCategories(["Alimentos"]);

    it("el valor elegido se rotula sin mostrar su id mientras no hay lista", () => {
        expect(keptOptions([], "loading", "abc")).toEqual([{ value: "abc", label: "Cargando…" }]);
        expect(keptOptions([], "error", "abc")).toEqual([{ value: "abc", label: "Categoría elegida" }]);
        expect(keptOptions([], "ready", "abc")).toEqual([]);
        expect(keptOptions([], "loading", "")).toEqual([]);
    });

    it("la consulta espera la lista y solo descarta lo desconocido cuando ya la tiene", () => {
        const known = items[0]?.id ?? "";
        expect(awaitingCategory("idle", "x")).toBe(true);
        expect(awaitingCategory("loading", "")).toBe(false);
        expect(awaitingCategory("error", "x")).toBe(false);
        expect(knownCategory({ status: "ready", items }, "x")).toBe("");
        expect(knownCategory({ status: "ready", items }, known)).toBe(known);
        expect(knownCategory({ status: "error", items: [] }, "x")).toBe("x");
    });
});
