import { CARD_ID } from "./installment-fixtures";
import { clampPage, PAGE_SIZE, parseListParams, serializeListParams, toListQuery } from "./installment-filters";

const params = (entries: Record<string, string>) => ({ get: (name: string) => entries[name] ?? null });

describe("parseListParams", () => {
    it("valores por defecto: sin tarjeta, «activas» y página 1", () => {
        expect(parseListParams(params({}))).toEqual({ accountId: "", status: "activas", page: 1 });
    });

    it("lee cuenta, estado y página válidos", () => {
        expect(parseListParams(params({ cuenta: CARD_ID, estado: "terminadas", pagina: "3" }))).toEqual({
            accountId: CARD_ID,
            status: "terminadas",
            page: 3,
        });
    });

    it("ignora una cuenta que no es UUID y un estado fuera del catálogo", () => {
        expect(parseListParams(params({ cuenta: "abc", estado: "otras" }))).toEqual({
            accountId: "",
            status: "activas",
            page: 1,
        });
    });

    it.each(["0", "abc", "1.5", "-2", "12345"])("ignora pagina=%s", (value) => {
        expect(parseListParams(params({ pagina: value })).page).toBe(1);
    });
});

describe("serializeListParams, toListQuery y clampPage", () => {
    it("omite lo que es valor por defecto", () => {
        expect(serializeListParams({ accountId: CARD_ID, status: "activas", page: 1 })).toEqual({
            cuenta: CARD_ID,
            estado: null,
            pagina: null,
        });
        expect(serializeListParams({ accountId: "", status: "todas", page: 2 })).toEqual({
            cuenta: null,
            estado: "todas",
            pagina: "2",
        });
    });

    it("activas → activa=true, terminadas → activa=false y todas → sin activa, con límite de 20", () => {
        const base = { accountId: CARD_ID, page: 2 };
        expect(toListQuery({ ...base, status: "activas" }, CARD_ID)).toEqual({
            cuenta: CARD_ID,
            page: 2,
            limit: PAGE_SIZE,
            activa: "true",
        });
        expect(toListQuery({ ...base, status: "terminadas" }, CARD_ID).activa).toBe("false");
        expect("activa" in toListQuery({ ...base, status: "todas" }, CARD_ID)).toBe(false);
        expect(PAGE_SIZE).toBe(20);
    });

    it("clampPage corrige una página fuera de rango a la última válida", () => {
        expect(clampPage(99, 4)).toBe(4);
        expect(clampPage(2, 4)).toBe(2);
        expect(clampPage(3, 0)).toBe(1);
    });
});
