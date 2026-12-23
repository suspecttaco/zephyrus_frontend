import { STATUS_META, type HistoryKind } from "@app/core/settlements";
import type { Person } from "./people";
import { SETTLEMENT_MESSAGES, SETTLEMENT_TEXTS } from "./settlements-texts";

const person = (name: string, isMe = false): Person => ({ id: name, name, isMe, known: true });
const me = person("Tú", true);
const ana = person("Ana");
const luis = person("Luis");

describe("SETTLEMENT_TEXTS", () => {
    it("conjuga las frases por parte", () => {
        expect(SETTLEMENT_TEXTS.owes(me, ana)).toBe("Debes a Ana");
        expect(SETTLEMENT_TEXTS.owes(luis, me)).toBe("Luis te debe");
        expect(SETTLEMENT_TEXTS.owes(luis, ana)).toBe("Luis debe a Ana");
        expect(SETTLEMENT_TEXTS.pair(me, ana)).toBe("Tú → Ana");
        expect(SETTLEMENT_TEXTS.pair(luis, me)).toBe("Luis → Tú");
    });

    it("las frases móviles acortan al acreedor anónimo a «·xxxx» y conservan los nombres reales", () => {
        const anonymous = person("Miembro ·30ad");
        const other = person("Miembro ·6f85");
        expect(SETTLEMENT_TEXTS.owesMobile(other, anonymous)).toBe("Miembro ·6f85 debe a ·30ad");
        expect(SETTLEMENT_TEXTS.owesMobile(anonymous, me)).toBe("Miembro ·30ad te debe");
        expect(SETTLEMENT_TEXTS.owesMobile(me, anonymous)).toBe("Debes a ·30ad");
        expect(SETTLEMENT_TEXTS.owesMobile(luis, ana)).toBe("Luis debe a Ana");
        expect(SETTLEMENT_TEXTS.owes(other, anonymous)).toBe("Miembro ·6f85 debe a Miembro ·30ad");
    });

    it("las cadenas del mockup de liquidaciones y de su detalle están tal cual", () => {
        expect(SETTLEMENT_TEXTS.kicker("Familia Gómez")).toBe("Hogar · Familia Gómez");
        expect(SETTLEMENT_TEXTS.kickerFallback).toBe("Hogar");
        expect(SETTLEMENT_TEXTS.title).toBe("Saldos, plan mínimo y liquidaciones");
        expect(SETTLEMENT_TEXTS.help).toBe(
            "Saldos por pares, transferencias sugeridas para liquidar todo y seguimiento en cinco estados.",
        );
        expect(SETTLEMENT_TEXTS.shellTitle).toBe("Liquidaciones");
        expect(SETTLEMENT_TEXTS.backToHome).toBe("Volver a hogar");
        expect(SETTLEMENT_TEXTS.summaryLabel).toBe("Resumen de la liquidación");
        expect(SETTLEMENT_TEXTS.amountToSettle).toBe("Monto a liquidar");
        expect(SETTLEMENT_TEXTS.creationDate).toBe("Fecha de creación");
        expect(SETTLEMENT_TEXTS.stepPending).toBe("Pendiente");
        expect(SETTLEMENT_TEXTS.stepNone).toBe("—");
        expect(SETTLEMENT_TEXTS.declareHelp).toBe(
            "Declara el pago cuando hayas realizado la transferencia para pasar a revisión.",
        );
        expect(SETTLEMENT_TEXTS.createdOn("19 dic 2026")).toBe("Creada el 19 dic 2026");
        expect(SETTLEMENT_TEXTS.stepMeta("Hoy", "Tú")).toBe("Hoy · Tú");
    });

    it("las líneas de nota bajo el resumen llevan su prefijo", () => {
        expect(SETTLEMENT_TEXTS.noteLine("SPEI 1")).toBe("Nota: SPEI 1");
        expect(SETTLEMENT_TEXTS.rejectedLine("No llegó")).toBe("Motivo: No llegó");
        expect(SETTLEMENT_TEXTS.cancelledLine("Duplicado")).toBe("Motivo de la cancelación: Duplicado");
    });

    it("pluraliza el titular del plan", () => {
        expect(SETTLEMENT_TEXTS.planHeadline(1)).toBe("1 transferencia");
        expect(SETTLEMENT_TEXTS.planHeadline(2)).toBe("2 transferencias");
        expect(SETTLEMENT_TEXTS.planHeadline(0)).toBe("0 transferencias");
    });

    it("usa los montos ya formateados", () => {
        expect(SETTLEMENT_TEXTS.planSettle("$25.00")).toBe("Saldar $25.00");
        expect(SETTLEMENT_TEXTS.markPartial("$40.00")).toBe("Saldo directo parcial: $40.00");
        expect(SETTLEMENT_TEXTS.overBalance("$40.00")).toBe("El monto no puede superar el saldo directo de $40.00.");
        expect(SETTLEMENT_TEXTS.settled(1500, ana, "$15.00")).toBe(
            "Pago registrado. Quedan $15.00 por saldar con Ana.",
        );
        expect(SETTLEMENT_TEXTS.settled(0, ana, "$0.00")).toBe("Saldo con Ana saldado.");
    });

    it("explica los dos caminos con el nombre del acreedor", () => {
        expect(SETTLEMENT_TEXTS.modeSettleHelp(ana)).toBe(
            "Queda verificado y reduce el saldo al instante. Ana no tiene que confirmarlo y no se puede deshacer.",
        );
        expect(SETTLEMENT_TEXTS.modeCreateHelp(ana)).toBe(
            "Ana la verá como pendiente y la notificará; tú declaras el pago y Ana lo verifica o lo rechaza. El saldo solo cambia al verificarse.",
        );
    });

    it("redacta la historia con «ti» cuando el autor es la sesión", () => {
        expect(SETTLEMENT_TEXTS.historyPhrase("notified", me, "CALCULATED_PENDING", "NOTIFIED")).toBe(
            "Notificada por ti",
        );
        expect(SETTLEMENT_TEXTS.historyPhrase("declared", luis, "NOTIFIED", "PAID_UNDER_REVIEW")).toBe(
            "Pago declarado por Luis",
        );
    });

    it.each<[HistoryKind, string]>([
        ["created", "Liquidación creada por Ana"],
        ["instant", "Saldada al instante por Ana"],
        ["notified", "Notificada por Ana"],
        ["declared", "Pago declarado por Ana"],
        ["rejected", "Pago rechazado por Ana"],
        ["verified", "Verificada por Ana"],
        ["cancelled", "Cancelada por Ana"],
    ])("la frase de %s", (kind, expected) => {
        expect(SETTLEMENT_TEXTS.historyPhrase(kind, ana, null, "NOTIFIED")).toBe(expected);
    });

    it("conjuga con la sesión como acreedora, sin «Tú» ante un verbo en tercera persona", () => {
        expect(SETTLEMENT_TEXTS.modeSettleHelp(me)).toBe(
            "Queda verificado y reduce el saldo al instante. No tienes que confirmarlo y no se puede deshacer.",
        );
        expect(SETTLEMENT_TEXTS.modeCreateHelp(me)).toBe(
            "La verás como pendiente y la notificarás; el pago se declara y tú lo verificas o lo rechazas. El saldo solo cambia al verificarse.",
        );
        expect(SETTLEMENT_TEXTS.confirmSettleTitle("$40.00", me)).toBe("¿Saldar $40.00 contigo?");
        expect(SETTLEMENT_TEXTS.confirmSettleTitle("$40.00", ana)).toBe("¿Saldar $40.00 con Ana?");
        expect(SETTLEMENT_TEXTS.settled(1500, me, "$15.00")).toBe("Pago registrado. Quedan $15.00 por saldar contigo.");
        expect(SETTLEMENT_TEXTS.settled(0, me, "$0.00")).toBe("Saldo contigo saldado.");
    });

    it("tras «entre» el pronombre va en minúscula", () => {
        expect(SETTLEMENT_TEXTS.verifyMessage(luis, me, "$40.00")).toBe(
            "Verificar y saldar reduce el saldo directo entre Luis y tú en $40.00 y no se puede deshacer.",
        );
        expect(SETTLEMENT_TEXTS.balanceChanged(me, ana, "$15.00")).toBe(
            "El saldo directo entre tú y Ana cambió: ahora es $15.00.",
        );
        expect(SETTLEMENT_TEXTS.balanceGone(luis, me)).toBe(
            "El saldo directo entre Luis y tú cambió: ya no hay saldo directo.",
        );
        expect(SETTLEMENT_TEXTS.balanceConflict(luis, me, "$40.00", "$10.00")).toContain("entre Luis y tú ya no cubre");
    });

    it("un par desconocido se muestra tal cual", () => {
        expect(SETTLEMENT_TEXTS.historyPhrase(null, ana, "NOTIFIED", "ARCHIVED")).toBe("NOTIFIED → ARCHIVED");
        expect(SETTLEMENT_TEXTS.historyPhrase(null, ana, null, "ARCHIVED")).toBe("— → ARCHIVED");
    });

    it("cada acción tiene etiqueta, aviso y las esperas existen", () => {
        expect(Object.keys(SETTLEMENT_TEXTS.actionLabels).sort()).toEqual(Object.keys(SETTLEMENT_TEXTS.done).sort());
        expect(SETTLEMENT_TEXTS.waiting.creditor_to_notify(ana)).toBe(
            "Esperando a que Ana notifique el cobro: hasta entonces no puedes declarar el pago.",
        );
        expect(SETTLEMENT_TEXTS.waiting.debtor_to_declare(luis)).toBe("Esperando a que Luis declare el pago.");
        expect(SETTLEMENT_TEXTS.waiting.creditor_to_verify(ana)).toBe(
            "Esperando a que Ana verifique o rechace tu pago.",
        );
    });

    it("el conflicto de saldo nombra a las partes, el monto y el saldo actual", () => {
        expect(SETTLEMENT_TEXTS.balanceConflict(luis, ana, "$40.00", "$15.00")).toContain(
            "el saldo directo entre Luis y Ana ya no cubre $40.00",
        );
    });

    it("ningún texto fijo está vacío ni en inglés del backend", () => {
        const strings: string[] = [];
        const walk = (value: unknown): void => {
            if (typeof value === "string") {
                strings.push(value);
            } else if (value !== null && typeof value === "object") {
                Object.values(value).forEach(walk);
            }
        };
        walk(SETTLEMENT_TEXTS);
        expect(strings.length).toBeGreaterThan(60);
        for (const text of strings) {
            expect(text.trim()).not.toBe("");
            expect(text).not.toMatch(/\b(Must be|Invalid|Required|Unknown field)\b/);
        }
    });

    it("los textos de campo cubren el monto y la nota con el catálogo", () => {
        expect(Object.keys(SETTLEMENT_MESSAGES.fields ?? {}).sort()).toEqual(["amountInCents", "notes"]);
    });

    it("las etiquetas de estado salen del modelo", () => {
        expect(Object.values(STATUS_META).map((meta) => meta.label)).toEqual([
            "Calculada",
            "Notificada",
            "Pagada en revisión",
            "Verificada",
            "Cancelada",
        ]);
    });
});
