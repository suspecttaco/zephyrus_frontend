import { readFileSync } from "node:fs";

const ROUTES = [
    "src/app/features/accounts/account-modal.routes.ts",
    "src/app/features/accounts/cutoffs/payment-modal.routes.ts",
    "src/app/features/accounts/installments/installment-modal.routes.ts",
    "src/app/features/accounts/movements/movement-modal.routes.ts",
    "src/app/features/accounts/recurring/recurring-modal.routes.ts",
];

// Del hogar: un archivo ansioso por prefijo (solo `loadChildren`) y un archivo diferido por área con guardas, textos y diálogo.
const HOUSEHOLD_EAGER = "src/app/features/household-modal.routes.ts";
const HOUSEHOLD_LAZY = [
    "src/app/features/groups/group-modal.routes.ts",
    "src/app/features/group-expenses/expense-modal.routes.ts",
    "src/app/features/settlements/settlement-modal.routes.ts",
    "src/app/features/household-debts/debt-modal.routes.ts",
    "src/app/features/accounts/people/personal-debt-modal.routes.ts",
    "src/app/features/accounts/people/contact-modal.routes.ts",
];

const importsFrom = (source: string) =>
    [...source.matchAll(/^import\s+[^;]*?from\s+"([^"]+)";/gms)].map((match) => ({
        typeOnly: match[0].startsWith("import type"),
        source: match[1],
    }));

const importsOf = (file: string) => importsFrom(readFileSync(file, "utf8"));

// La ruta de cuentas es de otra fase y trae sus textos completos de forma ansiosa (deuda conocida).
const ACCOUNT_ROUTE = "src/app/features/accounts/account-modal.routes.ts";

const violations = (entries: ReturnType<typeof importsFrom>) => {
    const eager = entries.filter((entry) => !entry.typeOnly);
    return [
        ...eager.filter((entry) => entry.source === "@app/shared"),
        ...eager.filter((entry) => /dialog\.component$|-page\.component$/.test(entry.source)),
    ];
};

describe("rutas auxiliares de los modales", () => {
    it.each(ROUTES)("%s no importa el barril de lo compartido ni código de formularios de forma ansiosa", (file) => {
        const eager = importsOf(file).filter((entry) => !entry.typeOnly);
        expect(violations(importsOf(file))).toEqual([]);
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

    it("el archivo ansioso de las rutas del hogar no importa nada de forma ansiosa: solo declara los prefijos diferidos", () => {
        expect(importsOf(HOUSEHOLD_EAGER).filter((entry) => !entry.typeOnly)).toEqual([]);
        const source = readFileSync(HOUSEHOLD_EAGER, "utf8");
        expect([...source.matchAll(/loadChildren: \(\) => import\("([^"]+)"\)/g)].map((match) => match[1])).toEqual([
            "./groups/group-modal.routes",
            "./invitations/join-modal.routes",
            "./group-expenses/expense-modal.routes",
            "./settlements/settlement-modal.routes",
            "./household-debts/debt-modal.routes",
            "./accounts/people/personal-debt-modal.routes",
            "./accounts/people/contact-modal.routes",
        ]);
    });

    it.each(HOUSEHOLD_LAZY)(
        "%s no importa el barril de lo compartido ni su diálogo de forma ansiosa y solo trae un archivo de textos de descarte",
        (file) => {
            const entries = importsOf(file);
            expect(violations(entries)).toEqual([]);
            expect(
                entries.filter(
                    (entry) =>
                        !entry.typeOnly && entry.source.endsWith("-texts") && !entry.source.endsWith("-discard-texts"),
                ),
            ).toEqual([]);
            expect(entries.filter((entry) => !entry.typeOnly && entry.source.endsWith("-discard-texts"))).toHaveLength(
                1,
            );
            expect(
                entries
                    .filter((entry) => !entry.typeOnly && entry.source.startsWith("@app/shared/"))
                    .map((e) => e.source),
            ).toEqual(expect.arrayContaining(["@app/shared/modal/modal-leave.guard"]));
        },
    );

    it("control negativo: un archivo que importa el barril o un diálogo de forma ansiosa se detecta", () => {
        const bad = importsFrom(
            [
                'import { modalLeaveGuard } from "@app/shared";',
                'import { GroupFormDialogComponent } from "./group-form-dialog.component";',
                'import { GroupsListPageComponent } from "./groups-list-page.component";',
                'import type { Routes } from "@angular/router";',
            ].join("\n"),
        );
        expect(violations(bad).map((entry) => entry.source)).toEqual([
            "@app/shared",
            "./group-form-dialog.component",
            "./groups-list-page.component",
        ]);
        expect(violations(importsFrom('import type { Foo } from "@app/shared";'))).toEqual([]);
    });
});
