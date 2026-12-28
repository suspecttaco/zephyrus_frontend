import { messageProblem, normalizeMessage, pagePath, screenSize } from "./feedback-model";

describe("mensaje del comentario (R5)", () => {
    it("normaliza CRLF a LF y recorta", () => {
        expect(normalizeMessage("  uno\r\ndos\r\n ")).toBe("uno\ndos");
    });

    it.each([
        ["", "Escribe tu comentario."],
        ["   \n  ", "Escribe tu comentario."],
        ["a".repeat(9), "Escribe al menos 10 caracteres."],
        [`  ${"a".repeat(9)}  `, "Escribe al menos 10 caracteres."],
        ["a".repeat(10), null],
        ["a".repeat(2000), null],
        ["a".repeat(2001), "Usa como máximo 2000 caracteres."],
        [`${"a".repeat(1999)}\r\n\r\n`, null],
        ["línea uno\n\tlínea dos", null],
        ["texto con \u0007 campana", "Quita los caracteres que no se pueden imprimir."],
        ["texto con \u007f borrado", "Quita los caracteres que no se pueden imprimir."],
        ["texto con \u009f control", "Quita los caracteres que no se pueden imprimir."],
        ["retorno suelto\raquí", "Quita los caracteres que no se pueden imprimir."],
    ])("%j -> %s", (message, problem) => {
        expect(messageProblem(message)).toBe(problem);
    });
});

describe("pantalla de origen (R7)", () => {
    it.each([
        ["/", "/"],
        ["/(modal:comentario)", "/"],
        ["/movimientos?vista=plazos", "/movimientos"],
        ["/cuentas/abc-1_2.x(modal:comentario)?q=1#seccion", "/cuentas/abc-1_2.x"],
        ["/reportes#arriba", "/reportes"],
        ["/cuentas;tipo=CASH/abc;x=1(modal:comentario)", "/cuentas/abc"],
    ])("%s -> %s", (url, path) => {
        expect(pagePath(url)).toBe(path);
    });

    it.each(["/buscar/a%20b", "/café", "", `/${"a".repeat(200)}`])("omite %j", (url) => {
        expect(pagePath(url)).toBeUndefined();
    });

    it("admite exactamente 200 caracteres", () => {
        expect(pagePath(`/${"a".repeat(199)}`)).toHaveLength(200);
    });
});

describe("tamaño de la ventana (R8)", () => {
    it("redondea a píxeles enteros", () => {
        expect(screenSize({ innerWidth: 412.4, innerHeight: 915.6 })).toEqual({ screenWidth: 412, screenHeight: 916 });
    });

    it("omite lo que sale de 1 a 10000", () => {
        expect(screenSize({ innerWidth: 0, innerHeight: 10_000 })).toEqual({ screenHeight: 10_000 });
        expect(screenSize({ innerWidth: 10_001, innerHeight: 1 })).toEqual({ screenHeight: 1 });
        expect(screenSize(null)).toEqual({});
    });
});
