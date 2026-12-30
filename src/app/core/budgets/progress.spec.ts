import { progressState } from "./progress";

describe("progressState", () => {
    it("avisa desde el 80 % y deja excedido a criterio del servidor", () => {
        expect(progressState({ usedPercent: 79.99, exceeded: false })).toBe("normal");
        expect(progressState({ usedPercent: 80, exceeded: false })).toBe("warning");
        expect(progressState({ usedPercent: 100, exceeded: false })).toBe("warning");
        expect(progressState({ usedPercent: 100.01, exceeded: true })).toBe("exceeded");
    });
});
