import {
    NOTIFICATION_TYPE_LIST,
    notification,
    CARD_ID,
    DEBT_ID,
    PERSONAL_DEBT_ID,
    RECURRING_ID,
    SETTLEMENT_ID,
} from "./notifications-fixtures";
import {
    canMarkNotifications,
    groupNameOf,
    metaOf,
    NOTIFICATION_TYPE_META,
    NOTIFICATION_TYPES,
    notificationTarget,
    stampOf,
    truncateForToast,
    type NotificationType,
} from "./notifications-model";

const ZONE = "America/Mexico_City";
const NOW_FIXED = new Date("2026-12-15T18:00:00Z");

const ENUM_TYPES: NotificationType[] = [
    "SETTLEMENT_CREATED",
    "SETTLEMENT_NOTIFIED",
    "SETTLEMENT_PAYMENT_DECLARED",
    "SETTLEMENT_PAYMENT_REJECTED",
    "SETTLEMENT_VERIFIED",
    "SETTLEMENT_CANCELLED",
    "CARD_CUTOFF_REMINDER",
    "HOUSEHOLD_DEBT_CREATED",
    "HOUSEHOLD_DEBT_COLLECTED",
    "HOUSEHOLD_DEBT_DISPUTED",
    "HOUSEHOLD_DEBT_DISPUTE_WITHDRAWN",
    "HOUSEHOLD_DEBT_DISPUTE_RESOLVED",
    "HOUSEHOLD_DEBT_CANCELLED",
    "HOUSEHOLD_DEBT_SETTLED",
    "CARD_PAYMENT_REMINDER",
    "INSTALLMENT_CHARGE_REMINDER",
    "RECURRING_PAYMENT_REMINDER",
    "DEBT_PAYMENT_REMINDER",
    "DEBT_COLLECTION_REMINDER",
    "RELEASE_NOTE",
];

describe("NOTIFICATION_TYPE_META", () => {
    it("cubre exactamente los 20 tipos del enum generado, cada uno con título, icono, tono y variante", () => {
        expect([...NOTIFICATION_TYPES].sort()).toEqual([...ENUM_TYPES].sort());
        expect(NOTIFICATION_TYPE_LIST).toHaveLength(20);
        for (const type of ENUM_TYPES) {
            const meta = NOTIFICATION_TYPE_META[type];
            expect(meta.title.length).toBeGreaterThan(0);
            expect(meta.icon).toMatch(/^[a-z_]+$/);
            expect(["neutral", "info", "warning", "success", "error"]).toContain(meta.tone);
            expect(["info", "warning"]).toContain(meta.toast);
        }
    });

    it("cada tipo tiene un título propio y solo rechazos, anulaciones, disputas y lo que hay que pagar avisan con advertencia", () => {
        const titles = ENUM_TYPES.map((type) => NOTIFICATION_TYPE_META[type].title);
        expect(new Set(titles).size).toBe(titles.length);
        const warnings = ENUM_TYPES.filter((type) => NOTIFICATION_TYPE_META[type].toast === "warning");
        expect(warnings.sort()).toEqual(
            [
                "CARD_PAYMENT_REMINDER",
                "DEBT_PAYMENT_REMINDER",
                "HOUSEHOLD_DEBT_DISPUTED",
                "SETTLEMENT_CANCELLED",
                "SETTLEMENT_PAYMENT_REJECTED",
            ].sort(),
        );
    });

    it("la novedad se titula «Novedades», con el icono de campaña y tono informativo (R20)", () => {
        expect(metaOf("RELEASE_NOTE")).toEqual({ title: "Novedades", icon: "campaign", tone: "info", toast: "info" });
    });

    it("un tipo nuevo del servidor cae en un título genérico sin romper", () => {
        expect(metaOf("ALGO_NUEVO")).toMatchObject({ title: "Notificaciones", icon: "notifications", toast: "info" });
        expect(metaOf("SETTLEMENT_NOTIFIED").title).toBe("Liquidación pendiente de pago");
    });
});

describe("notificationTarget", () => {
    it.each(ENUM_TYPES.filter((type) => type.startsWith("SETTLEMENT_")))("%s lleva a la liquidación", (type) => {
        expect(notificationTarget(notification(type))).toEqual({ path: ["/liquidaciones", SETTLEMENT_ID] });
    });

    it.each(ENUM_TYPES.filter((type) => type.startsWith("HOUSEHOLD_DEBT_")))("%s lleva a la deuda", (type) => {
        expect(notificationTarget(notification(type))).toEqual({ path: ["/deudas", DEBT_ID] });
    });

    it("la novedad lleva al historial, sin parámetros y sin depender de ningún id (R21, R22)", () => {
        const release = notification("RELEASE_NOTE");
        expect(release.amountInCents).toBeNull();
        expect(notificationTarget(release)).toEqual({ path: ["/novedades"] });
    });

    it("el corte de tarjeta lleva a la tarjeta con el corte avisado", () => {
        expect(notificationTarget(notification("CARD_CUTOFF_REMINDER"))).toEqual({
            path: ["/cuentas", CARD_ID],
            query: { corte: "2026-12-20" },
        });
    });

    it.each([
        ["liquidación sin id", notification("SETTLEMENT_CREATED", { settlementId: null })],
        ["deuda sin id", notification("HOUSEHOLD_DEBT_SETTLED", { householdDebtId: null })],
        ["corte sin tarjeta", notification("CARD_CUTOFF_REMINDER", { accountId: null })],
        ["corte sin fecha", notification("CARD_CUTOFF_REMINDER", { cutOffDate: null })],
    ])("%s se muestra sin enlace", (_name, value) => {
        expect(notificationTarget(value)).toBeNull();
    });
});

describe("stampOf", () => {
    it.each([
        ["hoy", "2026-12-15T20:20:00.000Z", "Hoy 14:20"],
        ["ayer", "2026-12-14T15:05:00.000Z", "Ayer 09:05"],
        ["mismo año", "2026-12-01T15:00:00.000Z", "1 dic"],
        ["otro año", "2025-11-25T15:00:00.000Z", "25 nov 2025"],
    ])("%s", (_name, createdAt, expected) => {
        expect(stampOf(createdAt, NOW_FIXED, ZONE)).toBe(expected);
    });

    it("usa la zona horaria para decidir el día", () => {
        expect(stampOf("2026-12-16T03:00:00.000Z", NOW_FIXED, ZONE)).toBe("Hoy 21:00");
    });
});

describe("canMarkNotifications", () => {
    it.each([
        ["READER", true],
        ["MEMBER", true],
        ["SYSTEM_ADMIN", true],
        [null, false],
    ] as const)("%s → %s", (role, expected) => {
        expect(canMarkNotifications(role)).toBe(expected);
    });
});

describe("truncateForToast", () => {
    it("deja intacto lo corto y recorta a 140 caracteres con elipsis", () => {
        expect(truncateForToast("corto")).toBe("corto");
        const long = "a".repeat(200);
        const cut = truncateForToast(long);
        expect(cut).toHaveLength(140);
        expect(cut.endsWith("…")).toBe(true);
        expect(truncateForToast("b".repeat(140))).toHaveLength(140);
    });
});

describe("groupNameOf", () => {
    const groups = [
        { id: "a", name: "Familia Gómez" },
        { id: "b", name: "Casa Roma 24" },
    ];

    it("solo da el nombre cuando la persona pertenece a más de un hogar", () => {
        expect(groupNameOf("a", groups)).toBe("Familia Gómez");
        expect(groupNameOf("a", [groups[0]])).toBeNull();
        expect(groupNameOf(null, groups)).toBeNull();
        expect(groupNameOf("a", null)).toBeNull();
        expect(groupNameOf("z", groups)).toBeNull();
    });
});

describe("recordatorios de pago (F68 R2-R4)", () => {
    it.each([
        ["CARD_PAYMENT_REMINDER", "Fecha límite de tarjeta", "event_upcoming", "warning", "warning"],
        ["INSTALLMENT_CHARGE_REMINDER", "Mensualidades por cargar", "calendar_month", "info", "info"],
        ["RECURRING_PAYMENT_REMINDER", "Pago recurrente próximo", "event_repeat", "info", "info"],
        ["DEBT_PAYMENT_REMINDER", "Deuda por pagar", "event_busy", "warning", "warning"],
        ["DEBT_COLLECTION_REMINDER", "Deuda por cobrar", "request_quote", "info", "info"],
    ] as const)("%s: título, icono, tono y variante", (type, title, icon, tone, toast) => {
        expect(metaOf(type)).toEqual({ title, icon, tone, toast });
    });

    it.each([
        ["fecha límite de tarjeta", notification("CARD_PAYMENT_REMINDER"), ["/cuentas", CARD_ID]],
        ["mensualidades", notification("INSTALLMENT_CHARGE_REMINDER"), ["/cuentas", CARD_ID]],
        ["pago recurrente", notification("RECURRING_PAYMENT_REMINDER"), ["/pagos-recurrentes", RECURRING_ID]],
        ["deuda del hogar por pagar", notification("DEBT_PAYMENT_REMINDER"), ["/deudas", DEBT_ID]],
        [
            "deuda del hogar por cobrar",
            notification("DEBT_COLLECTION_REMINDER", { personalDebtId: null, householdDebtId: DEBT_ID }),
            ["/deudas", DEBT_ID],
        ],
        [
            "deuda personal por cobrar",
            notification("DEBT_COLLECTION_REMINDER"),
            ["/contactos/deudas", PERSONAL_DEBT_ID],
        ],
    ])("%s lleva a lo que recuerda, sin parámetros", (_name, value, path) => {
        expect(notificationTarget(value)).toEqual({ path });
    });

    it.each([
        ["fecha límite sin tarjeta", notification("CARD_PAYMENT_REMINDER", { accountId: null })],
        ["mensualidades sin tarjeta", notification("INSTALLMENT_CHARGE_REMINDER", { accountId: null })],
        ["recurrente sin id", notification("RECURRING_PAYMENT_REMINDER", { recurringPaymentId: null })],
        ["por pagar sin deuda", notification("DEBT_PAYMENT_REMINDER", { householdDebtId: null })],
        ["por cobrar sin deuda", notification("DEBT_COLLECTION_REMINDER", { personalDebtId: null })],
    ])("%s se muestra sin enlace", (_name, value) => {
        expect(notificationTarget(value)).toBeNull();
    });
});
