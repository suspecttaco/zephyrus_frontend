import { globalMovement } from "./movement-fixtures";
import { describeGlobalMovement } from "./movement-model";

describe("describeGlobalMovement", () => {
    it("ingreso: signo +, tono de éxito, subtítulo con la cuenta", () => {
        const view = describeGlobalMovement(
            globalMovement({ type: "INCOME", description: "Quincena", accountName: "Nómina" }),
        );
        expect(view).toMatchObject({
            kind: "income",
            sign: "+",
            tone: "success",
            icon: "south_west",
            title: "Quincena",
            subtitle: "Nómina",
        });
        expect(view.accessible("$10.00")).toBe("Ingreso de $10.00");
    });

    it("egreso: signo −, tono de error y título por categoría si no hay descripción", () => {
        const view = describeGlobalMovement(globalMovement({ description: "", category: "RENT" }));
        expect(view).toMatchObject({ kind: "expense", sign: "−", tone: "error", title: "Renta" });
        expect(view.accessible("$10.00")).toBe("Egreso de $10.00");
    });

    it("sin descripción ni categoría el título es el tipo", () => {
        expect(describeGlobalMovement(globalMovement({ description: "  ", category: null })).title).toBe("Egreso");
    });

    it("transferencia: una sola fila neutra «Origen → Destino» con texto accesible completo", () => {
        const view = describeGlobalMovement(
            globalMovement({
                type: "TRANSFER",
                description: "",
                accountName: "Nómina",
                destinationAccountId: "x",
                destinationAccountName: "Ahorro",
            }),
        );
        expect(view).toMatchObject({
            kind: "transfer",
            tone: "neutral",
            icon: "swap_horiz",
            title: "Transferencia",
            subtitle: "Nómina → Ahorro",
        });
        expect(view.accessible("$500.00")).toBe("Transferencia de $500.00 de Nómina a Ahorro");
    });

    it("una transferencia con descripción la usa como título", () => {
        const view = describeGlobalMovement(
            globalMovement({ type: "TRANSFER", description: "Ahorro mensual", destinationAccountName: "Ahorro" }),
        );
        expect(view.title).toBe("Ahorro mensual");
    });

    it("una transferencia sin nombre de destino usa «otra cuenta»", () => {
        const view = describeGlobalMovement(globalMovement({ type: "TRANSFER", destinationAccountName: null }));
        expect(view.subtitle).toBe("Nómina BBVA → otra cuenta");
    });
});
