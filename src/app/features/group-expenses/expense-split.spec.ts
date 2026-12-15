import {
    buildEqualParticipants,
    buildExactParticipants,
    equalShares,
    equalSplit,
    splitDifference,
    sumOf,
    validateSplit,
    type SplitState,
} from "./expense-split";

const members = [{ userId: "a" }, { userId: "b" }, { userId: "c" }];

function state(patch: Partial<SplitState> = {}): SplitState {
    return { mode: "equal", marked: new Set(["a", "b", "c"]), amounts: new Map(), ...patch };
}

describe("equalSplit", () => {
    it.each([
        [10_000, 3, [3334, 3333, 3333]],
        [10_000, 2, [5000, 5000]],
        [1, 2, [1, 0]],
        [100, 2, [50, 50]],
        [5, 1, [5]],
        [2, 3, [1, 1, 0]],
        [0, 3, [0, 0, 0]],
    ])("%i entre %i → %j", (total, count, expected) => {
        expect(equalSplit(total, count)).toEqual(expected);
    });

    it("sin personas devuelve una lista vacía", () => {
        expect(equalSplit(100, 0)).toEqual([]);
    });

    it("200 participantes reparten sin perder un centavo", () => {
        const parts = equalSplit(1_000_000_007, 200);
        expect(parts).toHaveLength(200);
        expect(parts.filter((part) => part === 5_000_001)).toHaveLength(7);
        expect(sumOf(parts)).toBe(1_000_000_007);
    });

    it("la suma de las partes es el total en 50 combinaciones", () => {
        for (let i = 0; i < 50; i++) {
            const total = 1 + ((i * 7919) % 1_000_003);
            const count = 1 + ((i * 31) % 200);
            const parts = equalSplit(total, count);
            expect(sumOf(parts), `${String(total)}/${String(count)}`).toBe(total);
            expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
            expect([...parts].sort((a, b) => b - a)).toEqual(parts);
        }
    });
});

describe("sumOf y splitDifference", () => {
    it("suma enteros sin decimales flotantes (0.1 + 0.2 pesos son 30 centavos)", () => {
        expect(sumOf([10, 20])).toBe(30);
        expect(sumOf([10, null, 20])).toBe(30);
    });

    it("la diferencia lleva signo: positivo sobra, negativo falta", () => {
        expect(splitDifference(10_000, [3334, 3333, 3334])).toBe(1);
        expect(splitDifference(10_000, [3333, 3333, 3333])).toBe(-1);
        expect(splitDifference(10_000, [5000, 5000])).toBe(0);
    });
});

describe("participantes", () => {
    it("equal: solo los marcados, en el orden de la lista y sin montos", () => {
        expect(buildEqualParticipants(members, new Set(["c", "a"]))).toEqual([{ userId: "a" }, { userId: "c" }]);
    });

    it("exact: montos en centavos enteros en el orden de la lista", () => {
        const amounts = new Map([
            ["c", "33.33"],
            ["a", "33.34"],
            ["b", "33.33"],
        ]);
        expect(buildExactParticipants(members, new Set(["a", "b", "c"]), amounts)).toEqual([
            { userId: "a", amountInCents: 3334 },
            { userId: "b", amountInCents: 3333 },
            { userId: "c", amountInCents: 3333 },
        ]);
    });

    it("equalShares reparte entre los marcados y queda vacío sin total o sin marcados", () => {
        expect([...equalShares(members, new Set(["a", "c"]), 100)]).toEqual([
            ["a", 50],
            ["c", 50],
        ]);
        expect(equalShares(members, new Set(), 100).size).toBe(0);
        expect(equalShares(members, new Set(["a"]), null).size).toBe(0);
    });
});

describe("validateSplit", () => {
    it("partes iguales con todos marcados no tiene problemas", () => {
        expect(validateSplit(members, state(), 10_000)).toEqual([]);
    });

    it("ninguno marcado", () => {
        expect(validateSplit(members, state({ marked: new Set() }), 10_000)).toEqual([{ kind: "none_marked" }]);
    });

    it("más de 200 marcados", () => {
        const many = Array.from({ length: 201 }, (_, i) => ({ userId: `u${String(i)}` }));
        const marked = new Set(many.map((member) => member.userId));
        expect(validateSplit(many, state({ marked }), 10_000)).toEqual([{ kind: "too_many" }]);
    });

    it("personalizada: falta monto en quien está marcado vacío o en cero", () => {
        const amounts = new Map([
            ["a", "50.00"],
            ["b", "0"],
            ["c", ""],
        ]);
        expect(validateSplit(members, state({ mode: "custom", amounts }), 10_000)).toEqual([
            { kind: "missing_amount", userId: "b" },
            { kind: "missing_amount", userId: "c" },
            { kind: "mismatch", difference: -5000 },
        ]);
    });

    it("personalizada: la suma distinta del total es desajuste con signo", () => {
        const amounts = new Map([
            ["a", "33.35"],
            ["b", "33.33"],
            ["c", "33.33"],
        ]);
        expect(validateSplit(members, state({ mode: "custom", amounts }), 10_000)).toEqual([
            { kind: "mismatch", difference: 1 },
        ]);
    });

    it("personalizada: la suma exacta no tiene problemas y sin total no hay desajuste que medir", () => {
        const amounts = new Map([
            ["a", "33.34"],
            ["b", "33.33"],
            ["c", "33.33"],
        ]);
        expect(validateSplit(members, state({ mode: "custom", amounts }), 10_000)).toEqual([]);
        expect(validateSplit(members, state({ mode: "custom", amounts }), null)).toEqual([]);
    });
});
