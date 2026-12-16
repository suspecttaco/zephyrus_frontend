import { translateValidationMessage } from "@app/core/api";
import { formatMoney } from "@app/shared";
import { DEBT_MESSAGES, DEBT_TEXTS } from "./debts-texts";
import type { Person } from "./people";

const person = (name: string, isMe = false): Person => ({ id: name, name, isMe, known: true });
const me = person("Tú", true);
const ana = person("Ana");
const mariana = person("Mariana");

describe("DEBT_TEXTS", () => {
    it("conjuga las frases por parte", () => {
        expect(DEBT_TEXTS.owes(me, ana)).toBe("Debes a Ana");
        expect(DEBT_TEXTS.owes(mariana, me)).toBe("Mariana te debe");
        expect(DEBT_TEXTS.owes(mariana, ana)).toBe("Mariana debe a Ana");
        expect(DEBT_TEXTS.pair(me, ana)).toBe("Tú → Ana");
        expect(DEBT_TEXTS.pair(mariana, me)).toBe("Mariana → Tú");
    });

    it("pluraliza las deudas abiertas", () => {
        expect(DEBT_TEXTS.openCount(1)).toBe("1 deuda abierta");
        expect(DEBT_TEXTS.openCount(3)).toBe("3 deudas abiertas");
        expect(DEBT_TEXTS.openCount(0)).toBe("0 deudas abiertas");
    });

    it("usa los montos ya formateados por formatMoney", () => {
        expect(DEBT_TEXTS.theyOweYou(formatMoney(1000))).toBe("Te debe $10.00");
        expect(DEBT_TEXTS.youOweThem(formatMoney(5500))).toBe("Le debes $55.00");
        expect(DEBT_TEXTS.disputedBadge(formatMoney(2000))).toBe("En disputa $20.00");
        expect(DEBT_TEXTS.collectedOf(formatMoney(1000), formatMoney(3000))).toBe("Cobrado $10.00 de $30.00");
        expect(DEBT_TEXTS.collectAll(formatMoney(2500))).toBe("Cobrar todo ($25.00)");
        expect(DEBT_TEXTS.overRemaining(formatMoney(2500))).toBe("El cobro no puede superar lo pendiente: $25.00.");
        expect(DEBT_TEXTS.done.collected(formatMoney(3000))).toBe("Cobro registrado. Quedan $30.00.");
    });

    it("redacta cobros y disputas con «ti» para la sesión y marca la administración", () => {
        expect(DEBT_TEXTS.collectedBy(me, false)).toBe("Cobro registrado por ti");
        expect(DEBT_TEXTS.collectedBy(ana, false)).toBe("Cobro registrado por Ana");
        expect(DEBT_TEXTS.collectedBy(ana, true)).toBe("Cobro registrado por Ana (administración)");
        expect(DEBT_TEXTS.disputeOpened(me, "3 dic 2026")).toBe("Abierta por ti el 3 dic 2026");
        expect(DEBT_TEXTS.disputeOpened(mariana, "3 dic 2026")).toBe("Abierta por Mariana el 3 dic 2026");
    });

    it("las esperas citan al acreedor y la anulación a la persona o a ti", () => {
        expect(DEBT_TEXTS.waiting.debtor_in_dispute(ana)).toBe(
            "Esperando a que Ana resuelva tu disputa o retira la disputa tú.",
        );
        expect(DEBT_TEXTS.waiting.creditor_in_dispute()).toBe("En disputa: resuelve la disputa para volver a cobrar.");
        expect(DEBT_TEXTS.cancelMessage("Súper", "$40.00", mariana)).toBe(
            "¿Anular la deuda «Súper» de $40.00 con Mariana? Se revierte del saldo entre ustedes en Balances y no se puede deshacer. El gasto no se borra.",
        );
        expect(DEBT_TEXTS.cancelMessage("Súper", "$40.00", me)).toContain("con ti?");
        expect(DEBT_TEXTS.resolveKeepHelp(mariana)).toBe("Sigue vigente y Mariana ya no podrá disputarla de nuevo.");
        expect(DEBT_TEXTS.done.disputed(ana)).toBe("Disputa registrada. Ana la revisará.");
    });

    it("las esperas y los avisos fijos son los del spec", () => {
        expect(DEBT_TEXTS.collectNote).toBe(
            "El cobro se descuenta del saldo entre ustedes en Balances. Si este pago ya se registró como liquidación en Liquidaciones, no lo registres aquí.",
        );
        expect(DEBT_TEXTS.waiting.has_collections_no_cancel()).toBe(
            "Una deuda con cobros no se puede anular: cobra lo que falta o resuélvelo con el deudor.",
        );
        expect(DEBT_TEXTS.waiting.kept_no_dispute()).toBe(DEBT_TEXTS.keptNote);
        expect(DEBT_TEXTS.unknownResult).toBe(
            "No pudimos confirmar si se registró. Puedes volver a intentarlo: si ya se había registrado, no se duplicará.",
        );
        expect(DEBT_TEXTS.createConflictNew).toBe("Se alcanzó el límite de deudas abiertas del hogar o del acreedor.");
        expect(DEBT_TEXTS.staleConflict("Cobrada")).toBe("Otra persona ya cambió esta deuda a Cobrada.");
    });

    it("las etiquetas de acciones cubren las cinco acciones", () => {
        expect(Object.keys(DEBT_TEXTS.actionLabels).sort()).toEqual(
            ["cancel", "collect", "dispute", "resolve", "withdraw"].sort(),
        );
    });
});

describe("DEBT_MESSAGES", () => {
    it("traduce las frases del servidor por campo", () => {
        const t = (field: string, message: string) => translateValidationMessage(field, message, DEBT_MESSAGES);
        expect(t("concept", "Must be at most 200 characters.")).toBe("El concepto no puede superar 200 caracteres.");
        expect(t("notes", "Must be at most 500 characters.")).toBe("Las notas no pueden superar 500 caracteres.");
        expect(t("reason", "Must be at least 1 characters.")).toBe("Escribe el motivo de la disputa.");
        expect(t("source.description", "Must be at most 200 characters.")).toBe(
            "La descripción no puede superar 200 caracteres.",
        );
        expect(t("amountInCents", "Invalid type.")).toBe("Escribe un monto válido mayor a cero.");
        expect(t("amountInCents", "The value is invalid.")).toBe("Escribe un monto válido mayor a cero.");
    });
});
