import type { GlobalRole } from "../auth";
import { planRows } from "../balances";
import { directBalances, planPayments, triangleDirect, trianglePlan } from "../balances/balances-fixtures";
import { canManage, type GroupRole } from "../groups";
import { ANA_ID, LUIS_ID, REA_ID } from "../groups/group-fixtures";
import {
    availableActions,
    canWriteSettlements,
    directBalanceOf,
    explainConflict,
    historyKind,
    isActingAsManager,
    isKnownStatus,
    labelOf,
    pairVerdict,
    planAction,
    reachedSteps,
    STATUS_META,
    statusMeta,
    STEPS,
    waitingHint,
    ACTION_SUFFIX,
    ACTION_TARGET,
    type ActionContext,
    type SettlementAction,
    type SettlementStatus,
} from "./settlements-model";
import {
    cancelledHistory,
    completeHistory,
    createdHistory,
    entry,
    instantHistory,
    MARIANA_ID,
    rejectedHistory,
    retriedHistory,
    reviewHistory,
    settlementIn,
    D1,
    D3,
} from "./settlements-fixtures";

function context(global: GlobalRole, group: GroupRole | null, me: string): ActionContext {
    return { me, canWrite: canWriteSettlements(global, group), manager: canManage(global, group) };
}

const ROLES = {
    deudora: context("MEMBER", "MEMBER", MARIANA_ID),
    acreedora: context("MEMBER", "MEMBER", ANA_ID),
    gestorParte: context("MEMBER", "GROUP_ADMIN", ANA_ID),
    gestorAjeno: context("MEMBER", "GROUP_ADMIN", LUIS_ID),
    tercero: context("MEMBER", "MEMBER", LUIS_ID),
    lectora: context("MEMBER", "READER", REA_ID),
    readerGlobal: context("READER", "MEMBER", MARIANA_ID),
};

type Role = keyof typeof ROLES;
type Matrix = Record<SettlementStatus, Record<Role, SettlementAction[]>>;

// Resultados comprobados contra el servidor en memoria el 15 de diciembre.
const MATRIX: Matrix = {
    CALCULATED_PENDING: {
        deudora: ["remove"],
        acreedora: ["notify", "cancel"],
        gestorParte: ["notify", "cancel", "remove"],
        gestorAjeno: ["notify", "cancel", "remove"],
        tercero: [],
        lectora: [],
        readerGlobal: [],
    },
    NOTIFIED: {
        deudora: ["declare"],
        acreedora: ["cancel"],
        gestorParte: ["declare", "cancel"],
        gestorAjeno: ["declare", "cancel"],
        tercero: [],
        lectora: [],
        readerGlobal: [],
    },
    PAID_UNDER_REVIEW: {
        deudora: [],
        acreedora: ["verify", "reject", "cancel"],
        gestorParte: ["verify", "reject", "cancel"],
        gestorAjeno: ["verify", "reject", "cancel"],
        tercero: [],
        lectora: [],
        readerGlobal: [],
    },
    VERIFIED_SETTLED: {
        deudora: [],
        acreedora: [],
        gestorParte: [],
        gestorAjeno: [],
        tercero: [],
        lectora: [],
        readerGlobal: [],
    },
    CANCELLED: {
        deudora: ["remove"],
        acreedora: [],
        gestorParte: ["remove"],
        gestorAjeno: ["remove"],
        tercero: [],
        lectora: [],
        readerGlobal: [],
    },
};

describe("canWriteSettlements", () => {
    const cases: [GlobalRole, GroupRole | null, boolean][] = [
        ["HOUSEHOLD_ADMIN", "GROUP_ADMIN", true],
        ["HOUSEHOLD_ADMIN", "MEMBER", true],
        ["HOUSEHOLD_ADMIN", "READER", true],
        ["HOUSEHOLD_ADMIN", null, true],
        ["MEMBER", "GROUP_ADMIN", true],
        ["MEMBER", "MEMBER", true],
        ["MEMBER", "READER", false],
        ["MEMBER", null, false],
        ["READER", "GROUP_ADMIN", false],
        ["READER", "MEMBER", false],
        ["READER", "READER", false],
        ["READER", null, false],
    ];

    it.each(cases)("global %s y grupo %s → %s", (global, group, expected) => {
        expect(canWriteSettlements(global, group)).toBe(expected);
    });

    it("sin rol global no escribe", () => {
        expect(canWriteSettlements(null, "GROUP_ADMIN")).toBe(false);
    });
});

describe("availableActions", () => {
    for (const status of Object.keys(MATRIX) as SettlementStatus[]) {
        for (const role of Object.keys(ROLES) as Role[]) {
            it(`${status} para ${role}`, () => {
                expect(availableActions(settlementIn(status), ROLES[role])).toEqual(MATRIX[status][role]);
            });
        }
    }

    it("el deudor sin rol de gestor no puede cancelar ni declarar desde Calculada", () => {
        const actions = availableActions(settlementIn("CALCULATED_PENDING"), ROLES.deudora);
        expect(actions).not.toContain("cancel");
        expect(actions).not.toContain("declare");
    });

    it("sin sesión no ofrece nada", () => {
        const none: ActionContext = { me: null, canWrite: true, manager: false };
        expect(availableActions(settlementIn("NOTIFIED"), none)).toEqual([]);
    });

    it("un estado desconocido no ofrece acciones", () => {
        const unknown = { ...settlementIn("NOTIFIED"), status: "ARCHIVED" as SettlementStatus };
        expect(availableActions(unknown, ROLES.gestorParte)).toEqual([]);
    });
});

describe("waitingHint", () => {
    it("el deudor espera a que el acreedor notifique", () => {
        expect(waitingHint(settlementIn("CALCULATED_PENDING"), ROLES.deudora)).toBe("creditor_to_notify");
    });

    it("el acreedor espera la declaración del pago", () => {
        expect(waitingHint(settlementIn("NOTIFIED"), ROLES.acreedora)).toBe("debtor_to_declare");
    });

    it("el deudor espera la verificación", () => {
        expect(waitingHint(settlementIn("PAID_UNDER_REVIEW"), ROLES.deudora)).toBe("creditor_to_verify");
    });

    it("quien puede actuar, el tercero y quien no escribe no esperan", () => {
        expect(waitingHint(settlementIn("CALCULATED_PENDING"), ROLES.gestorParte)).toBeNull();
        expect(waitingHint(settlementIn("NOTIFIED"), ROLES.tercero)).toBeNull();
        expect(waitingHint(settlementIn("CALCULATED_PENDING"), ROLES.lectora)).toBeNull();
        expect(waitingHint(settlementIn("NOTIFIED"), ROLES.deudora)).toBeNull();
        expect(waitingHint(settlementIn("VERIFIED_SETTLED"), ROLES.deudora)).toBeNull();
    });
});

describe("isActingAsManager", () => {
    it("solo el gestor ajeno a la deuda actúa como administración", () => {
        const item = settlementIn("NOTIFIED");
        expect(isActingAsManager(item, ROLES.gestorAjeno)).toBe(true);
        expect(isActingAsManager(item, ROLES.gestorParte)).toBe(false);
        expect(isActingAsManager(item, ROLES.tercero)).toBe(false);
        expect(isActingAsManager(item, ROLES.lectora)).toBe(false);
    });
});

describe("pairVerdict", () => {
    const pair = { debtorId: MARIANA_ID, creditorId: ANA_ID };

    it("el deudor y el gestor registran; el acreedor raso espera; el resto nada", () => {
        expect(pairVerdict(pair, ROLES.deudora)).toBe("settle");
        expect(pairVerdict(pair, ROLES.gestorAjeno)).toBe("settle");
        expect(pairVerdict(pair, ROLES.gestorParte)).toBe("settle");
        expect(pairVerdict(pair, ROLES.acreedora)).toBe("creditor_waits");
        expect(pairVerdict(pair, ROLES.tercero)).toBe("none");
        expect(pairVerdict(pair, ROLES.lectora)).toBe("none");
        expect(pairVerdict(pair, ROLES.readerGlobal)).toBe("none");
    });
});

describe("planAction", () => {
    const rowsOf = (plan = planPayments(), direct: ReturnType<typeof directBalances> | null = directBalances()) =>
        planRows(plan, direct);

    it("parcial: la deudora salda su saldo directo", () => {
        expect(planAction(rowsOf()[0], ROLES.deudora)).toEqual({ kind: "settle", amountInCents: 4000, partial: true });
    });

    it("completo: Luis salda el monto del plan", () => {
        const luis = context("MEMBER", "MEMBER", LUIS_ID);
        expect(planAction(rowsOf()[1], luis)).toEqual({ kind: "settle", amountInCents: 2500, partial: false });
    });

    it("la acreedora no tiene acción y la lectora tampoco", () => {
        expect(planAction(rowsOf()[0], ROLES.acreedora)).toEqual({ kind: "creditor_waits" });
        expect(planAction(rowsOf()[0], ROLES.lectora)).toEqual({ kind: "none" });
    });

    it("el triángulo remite a saldar en pasos para todos", () => {
        const [row] = rowsOf(trianglePlan(), triangleDirect());
        expect(planAction(row, ROLES.deudora)).toEqual({ kind: "steps" });
        expect(planAction(row, ROLES.gestorParte)).toEqual({ kind: "steps" });
    });

    it("sin /balance no hay acción", () => {
        expect(planAction(rowsOf(planPayments(), null)[0], ROLES.deudora)).toEqual({ kind: "unknown" });
    });

    it("el gestor salda cualquier fila con saldo directo", () => {
        expect(planAction(rowsOf()[0], ROLES.gestorAjeno)).toEqual({
            kind: "settle",
            amountInCents: 4000,
            partial: true,
        });
    });
});

describe("directBalanceOf", () => {
    it("lee el sentido exacto y da 0 si no existe", () => {
        expect(directBalanceOf(directBalances(), MARIANA_ID, ANA_ID)).toBe(4000);
        expect(directBalanceOf(directBalances(), ANA_ID, MARIANA_ID)).toBe(0);
        expect(directBalanceOf([], MARIANA_ID, ANA_ID)).toBe(0);
    });
});

describe("reachedSteps", () => {
    it("creada: solo Calculada es la actual", () => {
        const steps = reachedSteps("CALCULATED_PENDING", createdHistory());
        expect(steps.current).toBe("CALCULATED_PENDING");
        expect([...steps.reached]).toEqual([]);
        expect(steps.rejected).toBeNull();
        expect(steps.instant).toBe(false);
        expect(steps.marks.get("CALCULATED_PENDING")).toEqual({ at: D1, actorUserId: MARIANA_ID });
    });

    it("en revisión: los dos anteriores alcanzados con fecha y autor", () => {
        const steps = reachedSteps("PAID_UNDER_REVIEW", reviewHistory());
        expect([...steps.reached]).toEqual(["CALCULATED_PENDING", "NOTIFIED"]);
        expect(steps.marks.get("PAID_UNDER_REVIEW")?.actorUserId).toBe(MARIANA_ID);
        expect(steps.marks.get("NOTIFIED")?.actorUserId).toBe(ANA_ID);
    });

    it("verificada: los cuatro primeros pasos y ningún no alcanzado", () => {
        const steps = reachedSteps("VERIFIED_SETTLED", completeHistory());
        expect([...steps.reached]).toEqual(["CALCULATED_PENDING", "NOTIFIED", "PAID_UNDER_REVIEW"]);
        expect(steps.unreached.size).toBe(0);
    });

    it("rechazada: vuelve a Calculada con el aviso y la nota", () => {
        const steps = reachedSteps("CALCULATED_PENDING", rejectedHistory());
        expect(steps.rejected).toEqual({ note: "No llegó el dinero" });
        expect([...steps.reached]).toEqual([]);
    });

    it("el reintento tras un rechazo ya no está rechazado y usa la última marca de cada paso", () => {
        const steps = reachedSteps("PAID_UNDER_REVIEW", retriedHistory());
        expect(steps.rejected).toBeNull();
        expect(steps.marks.get("PAID_UNDER_REVIEW")?.at).toBe("2026-12-05T19:00:00.000Z");
    });

    it("saldada al instante: solo Verificada alcanzada y los demás no alcanzados", () => {
        const steps = reachedSteps("VERIFIED_SETTLED", instantHistory());
        expect(steps.instant).toBe(true);
        expect([...steps.reached]).toEqual([]);
        expect([...steps.unreached]).toEqual(["CALCULATED_PENDING", "NOTIFIED", "PAID_UNDER_REVIEW"]);
    });

    it("cancelada desde Notificada: Pagada y Verificada no alcanzadas", () => {
        const steps = reachedSteps("CANCELLED", cancelledHistory());
        expect([...steps.reached]).toEqual(["CALCULATED_PENDING", "NOTIFIED"]);
        expect([...steps.unreached]).toEqual(["PAID_UNDER_REVIEW", "VERIFIED_SETTLED"]);
        expect(steps.current).toBe("CANCELLED");
    });

    it("sin historial el paso actual sale del estado y los anteriores por orden lineal", () => {
        const steps = reachedSteps("PAID_UNDER_REVIEW", null);
        expect([...steps.reached]).toEqual(["CALCULATED_PENDING", "NOTIFIED"]);
        expect(steps.marks.size).toBe(0);
        expect(reachedSteps("NOTIFIED", []).current).toBe("NOTIFIED");
    });

    it("cancelada sin historial solo conoce el primer paso", () => {
        const steps = reachedSteps("CANCELLED", null);
        expect([...steps.reached]).toEqual(["CALCULATED_PENDING"]);
    });
});

describe("historyKind", () => {
    const cases: [SettlementStatus | null, SettlementStatus, string | null][] = [
        [null, "CALCULATED_PENDING", "created"],
        [null, "VERIFIED_SETTLED", "instant"],
        ["CALCULATED_PENDING", "NOTIFIED", "notified"],
        ["NOTIFIED", "PAID_UNDER_REVIEW", "declared"],
        ["PAID_UNDER_REVIEW", "CALCULATED_PENDING", "rejected"],
        ["PAID_UNDER_REVIEW", "VERIFIED_SETTLED", "verified"],
        ["CALCULATED_PENDING", "CANCELLED", "cancelled"],
        ["NOTIFIED", "CANCELLED", "cancelled"],
        ["PAID_UNDER_REVIEW", "CANCELLED", "cancelled"],
        ["VERIFIED_SETTLED", "NOTIFIED", null],
        ["NOTIFIED", "VERIFIED_SETTLED", null],
    ];

    it.each(cases)("%s → %s es %s", (from, to, expected) => {
        expect(historyKind(entry(from, to, ANA_ID, D3))).toBe(expected);
    });

    it("un estado de destino nuevo no se reconoce", () => {
        const unknown = { fromStatus: "NOTIFIED", toStatus: "ARCHIVED" } as unknown as Parameters<
            typeof historyKind
        >[0];
        expect(historyKind(unknown)).toBeNull();
    });
});

describe("explainConflict", () => {
    it("estado cambiado", () => {
        expect(explainConflict("PAID_UNDER_REVIEW", { status: "CANCELLED" }, "verify", 4000, 4000)).toEqual({
            kind: "stale",
            status: "CANCELLED",
        });
    });

    it("verificar con el mismo estado: saldo directo actual", () => {
        expect(explainConflict("PAID_UNDER_REVIEW", { status: "PAID_UNDER_REVIEW" }, "verify", 1500, 4000)).toEqual({
            kind: "balance",
            availableInCents: 1500,
        });
    });

    it("otro caso o sin datos recargados es desconocido", () => {
        expect(explainConflict("NOTIFIED", { status: "NOTIFIED" }, "cancel", 4000, 4000)).toEqual({ kind: "unknown" });
        expect(explainConflict("PAID_UNDER_REVIEW", { status: "PAID_UNDER_REVIEW" }, "verify", null, 4000)).toEqual({
            kind: "unknown",
        });
        expect(explainConflict("PAID_UNDER_REVIEW", null, "verify", 100, 4000)).toEqual({ kind: "unknown" });
        expect(explainConflict("PAID_UNDER_REVIEW", { status: "PAID_UNDER_REVIEW" }, "verify", 4000, 4000)).toEqual({
            kind: "unknown",
        });
    });
});

describe("tablas exhaustivas", () => {
    const statuses: SettlementStatus[] = [
        "CALCULATED_PENDING",
        "NOTIFIED",
        "PAID_UNDER_REVIEW",
        "VERIFIED_SETTLED",
        "CANCELLED",
    ];

    it("STATUS_META cubre exactamente los cinco estados con texto, icono y tono", () => {
        expect(Object.keys(STATUS_META).sort()).toEqual([...statuses].sort());
        expect(
            statuses.map((status) => [STATUS_META[status].label, STATUS_META[status].icon, STATUS_META[status].tone]),
        ).toEqual([
            ["Calculada", "calculate", "neutral"],
            ["Notificada", "notifications", "info"],
            ["Pagada en revisión", "hourglass_top", "warning"],
            ["Verificada", "verified", "success"],
            ["Cancelada", "cancel", "error"],
        ]);
    });

    it("STEPS conserva el orden de los pasos", () => {
        expect(STEPS).toEqual(statuses);
    });

    it("las acciones apuntan a un estado y a una ruta cada una", () => {
        expect(ACTION_TARGET).toEqual({
            notify: "NOTIFIED",
            declare: "PAID_UNDER_REVIEW",
            verify: "VERIFIED_SETTLED",
            reject: "CALCULATED_PENDING",
            cancel: "CANCELLED",
        });
        expect(Object.values(ACTION_SUFFIX).sort()).toEqual([
            "anulada",
            "calculada_pendiente",
            "notificada",
            "pagada_en_revision",
            "verificada_liquidada",
        ]);
    });

    it("una etiqueta desconocida se muestra tal cual con insignia neutra", () => {
        expect(isKnownStatus("ARCHIVED")).toBe(false);
        expect(labelOf("ARCHIVED")).toBe("ARCHIVED");
        expect(statusMeta("ARCHIVED")).toEqual({ label: "ARCHIVED", icon: "help", tone: "neutral" });
        expect(labelOf("NOTIFIED")).toBe("Notificada");
    });
});
