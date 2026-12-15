import { categoryId } from "./expense-fixtures";
import {
    ALL_PERIODS,
    clampPage,
    monthLabel,
    monthOf,
    parseExpensesParams,
    serializeExpensesParams,
    shiftMonth,
} from "./expenses-params";

const NOW_MONTH = "2026-12";
const source = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

describe("parseExpensesParams", () => {
    it.each([
        [{}, { month: NOW_MONTH, categoryId: null, page: 1 }],
        [{ mes: "2026-11" }, { month: "2026-11", categoryId: null, page: 1 }],
        [{ mes: "todos" }, { month: ALL_PERIODS, categoryId: null, page: 1 }],
        [{ mes: "2026-13" }, { month: NOW_MONTH, categoryId: null, page: 1 }],
        [{ mes: "diciembre" }, { month: NOW_MONTH, categoryId: null, page: 1 }],
        [{ mes: "" }, { month: NOW_MONTH, categoryId: null, page: 1 }],
        [{ categoria: categoryId(2) }, { month: NOW_MONTH, categoryId: categoryId(2), page: 1 }],
        [{ categoria: "abc" }, { month: NOW_MONTH, categoryId: null, page: 1 }],
        [{ pagina: "3" }, { month: NOW_MONTH, categoryId: null, page: 3 }],
        [{ pagina: "0" }, { month: NOW_MONTH, categoryId: null, page: 1 }],
        [{ pagina: "-2" }, { month: NOW_MONTH, categoryId: null, page: 1 }],
        [{ pagina: "x" }, { month: NOW_MONTH, categoryId: null, page: 1 }],
    ])("%j", (values, expected) => {
        expect(parseExpensesParams(source(values), NOW_MONTH)).toEqual(expected);
    });

    it("una categoría que no está en el catálogo se descarta", () => {
        const known = [categoryId(1)];
        expect(parseExpensesParams(source({ categoria: categoryId(2) }), NOW_MONTH, known).categoryId).toBeNull();
        expect(parseExpensesParams(source({ categoria: categoryId(1) }), NOW_MONTH, known).categoryId).toBe(
            categoryId(1),
        );
    });
});

describe("serializeExpensesParams", () => {
    it("omite el mes en curso, «todas» y la página 1", () => {
        expect(serializeExpensesParams({ month: NOW_MONTH, categoryId: null, page: 1 }, NOW_MONTH)).toEqual({
            mes: null,
            categoria: null,
            pagina: null,
        });
    });

    it("conserva el resto", () => {
        expect(serializeExpensesParams({ month: "2026-11", categoryId: categoryId(1), page: 2 }, NOW_MONTH)).toEqual({
            mes: "2026-11",
            categoria: categoryId(1),
            pagina: "2",
        });
        expect(serializeExpensesParams({ month: ALL_PERIODS, categoryId: null, page: 1 }, NOW_MONTH)["mes"]).toBe(
            "todos",
        );
    });
});

describe("meses", () => {
    it("monthOf toma el mes de un día civil", () => {
        expect(monthOf("2026-12-15")).toBe("2026-12");
    });

    it.each([
        ["2026-12", 1, "2027-01"],
        ["2026-01", -1, "2025-12"],
        ["2026-12", -1, "2026-11"],
        ["2026-12", 0, "2026-12"],
    ])("shiftMonth(%s, %i) → %s", (month, delta, expected) => {
        expect(shiftMonth(month, delta)).toBe(expected);
    });

    it("monthLabel en español", () => {
        expect(monthLabel("2026-12")).toBe("diciembre de 2026");
        expect(monthLabel("2026-03")).toBe("marzo de 2026");
    });

    it("clampPage no pasa de la última página", () => {
        expect(clampPage(5, 3)).toBe(3);
        expect(clampPage(2, 3)).toBe(2);
        expect(clampPage(2, 0)).toBe(1);
    });
});
