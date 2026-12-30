import { myShareOf, othersShareOf } from "./shares";

const expense = {
    participations: [
        { userId: "a", amountInCents: 500 },
        { userId: "b", amountInCents: 300 },
        { userId: "c", amountInCents: 200 },
    ],
};

describe("participaciones de un gasto", () => {
    it("da la parte propia o null si no participa o no hay sesión", () => {
        expect(myShareOf(expense, "b")).toBe(300);
        expect(myShareOf(expense, "z")).toBeNull();
        expect(myShareOf(expense, null)).toBeNull();
    });

    it("suma las participaciones de los demás", () => {
        expect(othersShareOf(expense, "a")).toBe(500);
        expect(othersShareOf(expense, "z")).toBe(1000);
        expect(othersShareOf({ participations: [{ userId: "a", amountInCents: 100 }] }, "a")).toBe(0);
    });
});

describe("myShareOf con una parte de cero", () => {
    it("la trata como participación válida", () => {
        expect(myShareOf({ participations: [{ userId: "a", amountInCents: 0 }] }, "a")).toBe(0);
    });
});
