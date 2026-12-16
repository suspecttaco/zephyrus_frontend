import type { GlobalRole } from "@app/core/auth";
import type { GroupRole } from "../groups";
import {
    availableActions,
    canResolveWithCancel,
    canUseExpense,
    canWriteDebts,
    collectLimit,
    DEBT_STATUS_META,
    debtSentence,
    DISPUTE_LABELS,
    explainConflict,
    isActingAsManager,
    labelOf,
    snapshotOf,
    statusMeta,
    waitingHint,
    type DebtAction,
    type DebtRole,
    type DebtStatus,
} from "./household-debts-model";
import { asRole, debtIn, withCollected } from "./household-debts-fixtures";

const STATUSES: DebtStatus[] = ["ACTIVE", "DISPUTED", "SETTLED", "CANCELLED"];

describe("tablas exhaustivas", () => {
    it("DEBT_STATUS_META cubre los cuatro estados con texto, icono y tono", () => {
        expect(Object.keys(DEBT_STATUS_META).sort()).toEqual([...STATUSES].sort());
        expect(DEBT_STATUS_META).toEqual({
            ACTIVE: { label: "Activa", icon: "bolt", tone: "info" },
            DISPUTED: { label: "En disputa", icon: "gavel", tone: "warning" },
            SETTLED: { label: "Cobrada", icon: "check_circle", tone: "success" },
            CANCELLED: { label: "Anulada", icon: "block", tone: "neutral" },
        });
    });

    it("DISPUTE_LABELS cubre las tres resoluciones", () => {
        expect(DISPUTE_LABELS).toEqual({
            OPEN: "En disputa",
            WITHDRAWN: "Retirada",
            KEPT: "Resuelta a favor del acreedor",
        });
    });

    it("un estado desconocido se muestra tal cual con insignia neutra", () => {
        expect(statusMeta("ARCHIVED")).toEqual({ label: "ARCHIVED", icon: "help", tone: "neutral" });
        expect(labelOf("ARCHIVED")).toBe("ARCHIVED");
        expect(labelOf("DISPUTED")).toBe("En disputa");
    });
});

describe("availableActions: matriz comprobada contra el servidor", () => {
    const rows: [string, DebtStatus, DebtRole, number, boolean, DebtAction[]][] = [
        ["ACTIVE acreedor sin cobros", "ACTIVE", "creditor", 0, false, ["collect", "cancel"]],
        ["ACTIVE gestor ajeno sin cobros", "ACTIVE", "manager", 0, false, ["collect", "cancel"]],
        ["ACTIVE acreedor con cobros", "ACTIVE", "creditor", 1000, false, ["collect"]],
        ["ACTIVE gestor ajeno con cobros", "ACTIVE", "manager", 1000, false, ["collect"]],
        ["ACTIVE deudor", "ACTIVE", "debtor", 0, false, ["dispute"]],
        ["ACTIVE deudor con cobros", "ACTIVE", "debtor", 1000, false, ["dispute"]],
        ["ACTIVE deudor tras KEPT", "ACTIVE", "debtor", 0, true, []],
        ["ACTIVE acreedor tras KEPT", "ACTIVE", "creditor", 0, true, ["collect", "cancel"]],
        ["DISPUTED acreedor", "DISPUTED", "creditor", 0, false, ["resolve"]],
        ["DISPUTED gestor ajeno", "DISPUTED", "manager", 0, false, ["resolve"]],
        ["DISPUTED deudor", "DISPUTED", "debtor", 0, false, ["withdraw"]],
        ["SETTLED acreedor", "SETTLED", "creditor", 4000, false, []],
        ["SETTLED deudor", "SETTLED", "debtor", 4000, false, []],
        ["CANCELLED gestor", "CANCELLED", "manager", 0, false, []],
        ["CANCELLED deudor", "CANCELLED", "debtor", 0, false, []],
    ];

    it.each(rows)("%s", (_name, status, role, collected, kept, expected) => {
        const source = withCollected(
            debtIn(status, {
                role,
                ...(kept ? { dispute: { reason: "x", openedAt: "2026-12-03T18:00:00.000Z", resolution: "KEPT" } } : {}),
            }),
            collected,
        );
        expect(availableActions(source, true)).toEqual(expected);
        expect(availableActions(source, false)).toEqual([]);
    });

    it("un gestor que es parte conserva su rol: el deudor no cobra ni anula y la acreedora no disputa", () => {
        expect(availableActions(debtIn("ACTIVE", { role: "debtor" }), true)).toEqual(["dispute"]);
        expect(availableActions(debtIn("ACTIVE", { role: "creditor" }), true)).not.toContain("dispute");
    });

    it("el deudor con disputa retirada (WITHDRAWN) puede disputar otra vez", () => {
        const again = debtIn("ACTIVE", {
            role: "debtor",
            dispute: { reason: "x", openedAt: "2026-12-03T18:00:00.000Z", resolution: "WITHDRAWN" },
        });
        expect(availableActions(again, true)).toEqual(["dispute"]);
    });

    it("un rol o un estado nuevos del backend no ofrecen acciones", () => {
        const stranger = { ...debtIn("ACTIVE"), role: "auditor" } as unknown as ReturnType<typeof debtIn>;
        expect(availableActions(stranger, true)).toEqual([]);
        const future = { ...debtIn("ACTIVE"), status: "ARCHIVED" } as unknown as ReturnType<typeof debtIn>;
        expect(availableActions(future, true)).toEqual([]);
    });
});

describe("waitingHint", () => {
    const kept = {
        dispute: { reason: "x", openedAt: "2026-12-03T18:00:00.000Z", resolution: "KEPT" as const },
    };

    it.each([
        ["creditor", "DISPUTED", 0, "creditor_in_dispute"],
        ["manager", "DISPUTED", 0, "creditor_in_dispute"],
        ["debtor", "DISPUTED", 0, "debtor_in_dispute"],
        ["creditor", "ACTIVE", 1000, "has_collections_no_cancel"],
        ["creditor", "ACTIVE", 0, null],
        ["debtor", "ACTIVE", 0, null],
        ["creditor", "SETTLED", 4000, null],
        ["debtor", "CANCELLED", 0, null],
    ] as const)("%s en %s con %i cobrado", (role, status, collected, expected) => {
        expect(waitingHint(withCollected(debtIn(status, { role }), collected), true)).toBe(expected);
    });

    it("el deudor tras KEPT ve la nota de que no puede disputar de nuevo", () => {
        expect(waitingHint(debtIn("ACTIVE", { role: "debtor", ...kept }), true)).toBe("kept_no_dispute");
        expect(waitingHint(debtIn("ACTIVE", { role: "creditor", ...kept }), true)).toBeNull();
    });

    it("sin permiso de escritura no hay esperas", () => {
        expect(waitingHint(debtIn("DISPUTED", { role: "debtor" }), false)).toBeNull();
    });
});

describe("canWriteDebts", () => {
    const table: [GlobalRole, GroupRole | null, boolean][] = [
        ["HOUSEHOLD_ADMIN", null, true],
        ["HOUSEHOLD_ADMIN", "READER", true],
        ["MEMBER", "GROUP_ADMIN", true],
        ["MEMBER", "MEMBER", true],
        ["MEMBER", "READER", false],
        ["MEMBER", null, false],
        ["READER", "GROUP_ADMIN", false],
        ["READER", "MEMBER", false],
    ];

    it.each(table)("global %s × grupo %s → %s", (global, group, expected) => {
        expect(canWriteDebts(global, group)).toBe(expected);
    });

    it("sin sesión no se escribe", () => {
        expect(canWriteDebts(null, "GROUP_ADMIN")).toBe(false);
    });
});

describe("explainConflict (D14)", () => {
    const active = debtIn("ACTIVE");

    it("un estado distinto del que se veía es «stale»", () => {
        expect(explainConflict(snapshotOf(active), debtIn("SETTLED"), "collect", { sentInCents: 100 })).toEqual({
            kind: "stale",
            status: "SETTLED",
        });
    });

    it("cobrar más de lo pendiente sin cambio de estado es «balance»", () => {
        const after = withCollected(active, 3500);
        expect(explainConflict(snapshotOf(active), after, "collect", { sentInCents: 1000 })).toEqual({
            kind: "balance",
            remainingInCents: 500,
        });
    });

    it("disputar con KEPT es «kept»", () => {
        const after = debtIn("ACTIVE", {
            dispute: { reason: "x", openedAt: "2026-12-03T18:00:00.000Z", resolution: "KEPT" },
        });
        expect(explainConflict(snapshotOf(active), after, "dispute")).toEqual({ kind: "kept" });
    });

    it("anular o resolver con anulación con cobros es «collections»", () => {
        const after = withCollected(active, 1000);
        expect(explainConflict(snapshotOf(active), after, "cancel")).toEqual({ kind: "collections" });
        const disputed = debtIn("DISPUTED");
        const collected = withCollected(disputed, 1000);
        expect(explainConflict(snapshotOf(disputed), collected, "resolve", { cancelling: true })).toEqual({
            kind: "collections",
        });
        expect(explainConflict(snapshotOf(disputed), collected, "resolve", { cancelling: false })).toEqual({
            kind: "unknown",
        });
    });

    it("sin deuda recargada o sin pista, es desconocido", () => {
        expect(explainConflict(snapshotOf(active), null, "collect")).toEqual({ kind: "unknown" });
        expect(explainConflict(snapshotOf(active), active, "withdraw")).toEqual({ kind: "unknown" });
        expect(explainConflict(snapshotOf(active), active, "collect", { sentInCents: 100 })).toEqual({
            kind: "unknown",
        });
    });
});

describe("funciones pequeñas", () => {
    it("debtSentence se conjuga por parte", () => {
        const me = { name: "Tú", isMe: true };
        const ana = { name: "Ana", isMe: false };
        const mariana = { name: "Mariana", isMe: false };
        expect(debtSentence(me, ana)).toBe("Debes a Ana");
        expect(debtSentence(mariana, me)).toBe("Mariana te debe");
        expect(debtSentence(mariana, ana)).toBe("Mariana debe a Ana");
    });

    it("canResolveWithCancel, collectLimit e isActingAsManager leen el propio objeto", () => {
        expect(canResolveWithCancel(debtIn("DISPUTED"))).toBe(true);
        expect(canResolveWithCancel(withCollected(debtIn("DISPUTED"), 1))).toBe(false);
        expect(collectLimit(withCollected(debtIn("ACTIVE"), 1500))).toBe(2500);
        expect(isActingAsManager(asRole(debtIn("ACTIVE"), "manager"))).toBe(true);
        expect(isActingAsManager(asRole(debtIn("ACTIVE"), "creditor"))).toBe(false);
    });

    it("canUseExpense: el pagador o quien administra, con escritura", () => {
        expect(canUseExpense({ paidBy: "a" }, "a", false, true)).toBe(true);
        expect(canUseExpense({ paidBy: "b" }, "a", false, true)).toBe(false);
        expect(canUseExpense({ paidBy: "b" }, "a", true, true)).toBe(true);
        expect(canUseExpense({ paidBy: "a" }, "a", false, false)).toBe(false);
        expect(canUseExpense({ paidBy: "a" }, null, false, true)).toBe(false);
    });
});
