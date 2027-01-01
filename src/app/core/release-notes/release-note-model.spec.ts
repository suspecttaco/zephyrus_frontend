import { parseBlocks } from "./release-note-model";

describe("parseBlocks (R3)", () => {
    it("agrupa las líneas con «- » en una lista y conserva los saltos de los párrafos", () => {
        expect(parseBlocks("Primera\nSegunda\n- uno\n- dos\nCierre")).toEqual([
            { kind: "paragraph", text: "Primera\nSegunda" },
            { kind: "list", items: ["uno", "dos"] },
            { kind: "paragraph", text: "Cierre" },
        ]);
    });

    it("normaliza CRLF, conserva la línea en blanco intermedia y recorta las de los extremos", () => {
        expect(parseBlocks("\r\nA\r\n\r\nB\r\n")).toEqual([{ kind: "paragraph", text: "A\n\nB" }]);
    });

    it("sin espacio tras el guion no es viñeta", () => {
        expect(parseBlocks("-5 grados\n -x")).toEqual([{ kind: "paragraph", text: "-5 grados\n -x" }]);
    });

    it("solo viñetas, y una línea en blanco separa dos listas", () => {
        expect(parseBlocks("- a\n\n- b")).toEqual([
            { kind: "list", items: ["a"] },
            { kind: "list", items: ["b"] },
        ]);
    });
});
