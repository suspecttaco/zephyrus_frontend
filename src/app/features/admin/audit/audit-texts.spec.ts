import type { components } from "@app/core/api";
import {
    ACTION_GROUPS,
    AUDIT_ACTION_LABELS,
    isAction,
    AUDIT_ENTITY_LABELS,
    AUDIT_OUTCOME_LABELS,
    AUDIT_REASON_LABELS,
    actionLabel,
    entityLabel,
    reasonLabel,
    type AuditAction,
    type AuditEntity,
    type AuditOutcome,
    type AuditReason,
} from "./audit-texts";

type Schemas = components["schemas"];

describe("catálogos de la bitácora", () => {
    it("las tablas tienen exactamente las claves de los enums del esquema", () => {
        expectTypeOf<keyof typeof AUDIT_ACTION_LABELS>().toEqualTypeOf<
            Schemas["DomainEventType"] | Schemas["SecurityAuditAction"]
        >();
        expectTypeOf<keyof typeof AUDIT_ACTION_LABELS>().toEqualTypeOf<AuditAction>();
        expectTypeOf<keyof typeof AUDIT_ENTITY_LABELS>().toEqualTypeOf<
            Schemas["DomainAggregate"] | Schemas["SecurityAuditEntity"]
        >();
        expectTypeOf<keyof typeof AUDIT_ENTITY_LABELS>().toEqualTypeOf<AuditEntity>();
        expectTypeOf<keyof typeof AUDIT_OUTCOME_LABELS>().toEqualTypeOf<Schemas["AuditOutcome"]>();
        expectTypeOf<keyof typeof AUDIT_OUTCOME_LABELS>().toEqualTypeOf<AuditOutcome>();
        expectTypeOf<keyof typeof AUDIT_REASON_LABELS>().toEqualTypeOf<AuditReason>();
        expect(Object.keys(AUDIT_ACTION_LABELS)).toHaveLength(87);
        expect(Object.keys(AUDIT_ENTITY_LABELS)).toHaveLength(18);
        expect(Object.keys(AUDIT_OUTCOME_LABELS)).toHaveLength(5);
        expect(Object.keys(AUDIT_REASON_LABELS)).toHaveLength(10);
    });

    it("ninguna etiqueta está vacía y las frases no llevan sujeto ni monto", () => {
        for (const table of [AUDIT_ACTION_LABELS, AUDIT_ENTITY_LABELS, AUDIT_OUTCOME_LABELS, AUDIT_REASON_LABELS]) {
            for (const label of Object.values(table)) {
                expect(label.trim()).not.toBe("");
            }
        }
        expect(AUDIT_ACTION_LABELS["expense.created"]).toBe("Registró un gasto");
        expect(AUDIT_ACTION_LABELS["user.role_changed"]).toBe("Cambió el rol de un usuario");
        expect(AUDIT_ACTION_LABELS["auth.login_failed"]).toBe("Inicio de sesión fallido");
        expect(AUDIT_ACTION_LABELS["access.denied"]).toBe("Acceso denegado");
        expect(AUDIT_ACTION_LABELS["security.audit_suppressed"]).toBe("Se suprimieron avisos de seguridad repetidos");
        expect(AUDIT_ACTION_LABELS["auth.refresh_reuse_detected"]).toBe("Se reutilizó una sesión renovable");
    });

    it("los textos de resultado y motivo son los del spec", () => {
        expect(Object.values(AUDIT_OUTCOME_LABELS)).toEqual([
            "Correcto",
            "Fallido",
            "Denegado",
            "Limitado",
            "Suprimido",
        ]);
        expect(Object.values(AUDIT_REASON_LABELS)).toEqual([
            "Rol insuficiente",
            "No es dueño ni miembro",
            "Regla de política",
            "Usuario desconocido",
            "Contraseña incorrecta",
            "Demasiados intentos",
            "Correo ya registrado",
            "Ráfaga por clave",
            "Ráfaga por IP",
            "Enlace no válido",
        ]);
    });

    it("el borrado de cuenta y su bloqueo tienen etiqueta propia", () => {
        expect(actionLabel("auth.account_deleted")).toBe("Eliminó una cuenta");
        expect(actionLabel("auth.account_deletion_blocked")).toBe("Borrado de cuenta bloqueado");
    });

    it("las acciones del acceso con Google tienen etiqueta propia", () => {
        expect(actionLabel("auth.google_linked")).toBe("Vinculó Google");
        expect(actionLabel("auth.google_unlinked")).toBe("Desvinculó Google");
        expect(actionLabel("auth.google_rejected")).toBe("Acceso con Google rechazado");
    });

    it("el cambio de fecha de asiento tiene etiqueta propia", () => {
        expect(actionLabel("installment_purchase.updated")).toBe("Editó una compra a plazos");
        expect(actionLabel("installment_purchase.rescheduled")).toBe(
            "Cambió la fecha de asiento de una compra a plazos",
        );
    });

    it("un código desconocido se muestra entre comillas y no rompe", () => {
        expect(actionLabel("nueva.accion")).toBe("«nueva.accion»");
        expect(entityLabel("galaxia")).toBe("«galaxia»");
        expect(reasonLabel("otro")).toBe("«otro»");
        expect(actionLabel("toString")).toBe("«toString»");
        expect(actionLabel("expense.created")).toBe("Registró un gasto");
    });

    it("el agrupado por entidad contiene las 87 acciones, cada una bajo la entidad de su prefijo", () => {
        expect(ACTION_GROUPS.reduce((total, group) => total + group.actions.length, 0)).toBe(87);
        for (const group of ACTION_GROUPS) {
            expect(group.label).toBe(entityLabel(group.entity));
            for (const action of group.actions) {
                expect(action.value.startsWith(`${group.entity}.`)).toBe(true);
            }
        }
        expect(ACTION_GROUPS.find((group) => group.entity === "auth")?.actions).toHaveLength(21);
    });

    it("F65 R11: los eventos de soporte tienen etiqueta y se pueden filtrar", () => {
        const support = ACTION_GROUPS.find((group) => group.entity === "user")?.actions.filter((action) =>
            action.value.startsWith("user.support_"),
        );
        expect(support?.map((action) => [action.value, action.label])).toEqual([
            ["user.support_password_link_requested", "Pidió un enlace de contraseña para una cuenta"],
            ["user.support_password_link_failed", "No se pudo enviar un enlace de contraseña"],
            ["user.support_email_change_requested", "Pidió cambiar el correo de una cuenta"],
            ["user.support_email_change_confirmed", "Confirmó un cambio de correo"],
            ["user.support_email_change_cancelled", "Canceló un cambio de correo"],
            ["user.support_email_change_applied", "Aplicó un cambio de correo"],
            ["user.support_email_change_failed", "No se completó una solicitud de soporte"],
        ]);
        expect(isAction("user.support_email_change_failed")).toBe(true);
    });
});
