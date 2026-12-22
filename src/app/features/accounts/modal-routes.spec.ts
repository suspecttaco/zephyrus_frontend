import { readFileSync } from "node:fs";

const ROUTES = [
    "src/app/features/accounts/account-modal.routes.ts",
    "src/app/features/accounts/cutoffs/payment-modal.routes.ts",
    "src/app/features/accounts/installments/installment-modal.routes.ts",
    "src/app/features/accounts/movements/movement-modal.routes.ts",
    "src/app/features/accounts/recurring/recurring-modal.routes.ts",
];

const importsOf = (file: string) =>
    [...readFileSync(file, "utf8").matchAll(/^import\s+[^;]*?from\s+"([^"]+)";/gms)].map((match) => ({
        typeOnly: match[0].startsWith("import type"),
        source: match[1],
    }));

// La ruta de cuentas es de otra fase y trae sus textos completos de forma ansiosa (deuda conocida).
const ACCOUNT_ROUTE = "src/app/features/accounts/account-modal.routes.ts";

describe("rutas auxiliares de los modales", () => {
    it.each(ROUTES)("%s no importa el barril de lo compartido ni código de formularios de forma ansiosa", (file) => {
        const eager = importsOf(file).filter((entry) => !entry.typeOnly);
        expect(eager.filter((entry) => entry.source === "@app/shared")).toEqual([]);
        expect(eager.filter((entry) => /dialog\.component$|-page\.component$/.test(entry.source))).toEqual([]);
        expect(eager.filter((entry) => entry.source.startsWith("@app/shared/")).map((entry) => entry.source)).toEqual(
            expect.arrayContaining(["@app/shared/modal/modal-leave.guard"]),
        );
    });

    it.each(ROUTES.filter((file) => file !== ACCOUNT_ROUTE))(
        "%s solo trae de forma ansiosa los textos de descarte",
        (file) => {
            const texts = importsOf(file)
                .filter((entry) => !entry.typeOnly && entry.source.endsWith("-texts"))
                .map((entry) => entry.source);
            expect(texts.every((source) => source.endsWith("-discard-texts"))).toBe(true);
            expect(texts).toHaveLength(1);
        },
    );
});
