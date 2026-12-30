import type { components } from "@app/core/api";

export type AuditEntry = components["schemas"]["AuditLog"];
export type AuditPage = components["schemas"]["AuditLogPage"];
export type AuditAction = AuditEntry["action"];
export type AuditEntity = AuditEntry["entity"];
export type AuditOutcome = AuditEntry["outcome"];
export type AuditReason = NonNullable<AuditEntry["reason"]>;

export const AUDIT_ACTION_LABELS = {
    "expense.created": "Registró un gasto",
    "expense.updated": "Editó un gasto",
    "expense.deleted": "Eliminó un gasto",
    "participation.created": "Agregó una participación en un gasto",
    "participation.updated": "Cambió una participación en un gasto",
    "participation.deleted": "Quitó una participación de un gasto",
    "settlement.created": "Creó una liquidación",
    "settlement.updated": "Editó una liquidación",
    "settlement.deleted": "Eliminó una liquidación",
    "settlement.status_changed": "Cambió el estado de una liquidación",
    "settlement.settled": "Saldó una liquidación",
    "account.created": "Creó una cuenta",
    "account.updated": "Editó una cuenta",
    "account.deleted": "Eliminó una cuenta",
    "movement.created": "Registró un movimiento",
    "movement.updated": "Editó un movimiento",
    "movement.deleted": "Eliminó un movimiento",
    "installment_purchase.created": "Registró una compra a plazos",
    "installment_purchase.paid": "Pagó una mensualidad de una compra a plazos",
    "installment_purchase.advanced": "Adelantó pagos de una compra a plazos",
    "installment_purchase.cancelled": "Canceló una compra a plazos",
    "installment_purchase.charged": "Se cobró una mensualidad de una compra a plazos",
    "installment_purchase.rescheduled": "Cambió la fecha de asiento de una compra a plazos",
    "installment_purchase.updated": "Editó una compra a plazos",
    "user.role_changed": "Cambió el rol de un usuario",
    "user.support_password_link_requested": "Pidió un enlace de contraseña para una cuenta",
    "user.support_password_link_failed": "No se pudo enviar un enlace de contraseña",
    "user.support_email_change_requested": "Pidió cambiar el correo de una cuenta",
    "user.support_email_change_confirmed": "Confirmó un cambio de correo",
    "user.support_email_change_cancelled": "Canceló un cambio de correo",
    "user.support_email_change_applied": "Aplicó un cambio de correo",
    "user.support_email_change_failed": "No se completó una solicitud de soporte",
    "loan.registered": "Registró un préstamo",
    "loan.payment_registered": "Registró un pago de un préstamo",
    "loan.liquidated": "Liquidó un préstamo",
    "investment.created": "Registró una inversión",
    "investment.contribution_registered": "Registró una aportación a una inversión",
    "investment.return_registered": "Registró un rendimiento de una inversión",
    "shopping_list.created": "Creó una lista de compras",
    "shopping_list.item_added": "Agregó un artículo a una lista de compras",
    "shopping_list.item_purchased": "Marcó un artículo como comprado",
    "contact.created": "Agregó un contacto",
    "contact.updated": "Editó un contacto",
    "contact.archived": "Archivó un contacto",
    "contact.restored": "Restauró un contacto",
    "contact.deleted": "Eliminó un contacto",
    "personal_debt.created": "Registró una deuda personal",
    "personal_debt.collected": "Registró un cobro de una deuda personal",
    "personal_debt.settled": "Saldó una deuda personal",
    "personal_debt.cancelled": "Anuló una deuda personal",
    "personal_debt.installments_synced": "Sincronizó las mensualidades de una deuda personal",
    "personal_debt.due_date_changed": "Cambió el vencimiento de una deuda personal",
    "household_debt.created": "Registró una deuda del hogar",
    "household_debt.collected": "Registró un cobro de una deuda del hogar",
    "household_debt.settled": "Saldó una deuda del hogar",
    "household_debt.cancelled": "Anuló una deuda del hogar",
    "household_debt.disputed": "Disputó una deuda del hogar",
    "household_debt.dispute_withdrawn": "Retiró la disputa de una deuda del hogar",
    "household_debt.dispute_resolved": "Resolvió la disputa de una deuda del hogar",
    "household_debt.due_date_changed": "Cambió el vencimiento de una deuda del hogar",
    "recurring_payment.created": "Creó un pago recurrente",
    "recurring_payment.updated": "Editó un pago recurrente",
    "recurring_payment.deleted": "Eliminó un pago recurrente",
    "user_preferences.updated": "Actualizó sus preferencias",
    "auth.login_succeeded": "Inició sesión",
    "auth.login_failed": "Inicio de sesión fallido",
    "auth.login_throttled": "Inicio de sesión limitado por demasiados intentos",
    "auth.register_succeeded": "Se registró",
    "auth.register_failed": "Registro fallido",
    "access.denied": "Acceso denegado",
    "security.audit_suppressed": "Se suprimieron avisos de seguridad repetidos",
    "auth.refresh_reuse_detected": "Se reutilizó una sesión renovable",
    "auth.refresh_throttled": "Renovación de sesión limitada",
    "auth.password_reset_requested": "Pidió restablecer la contraseña",
    "auth.password_reset_completed": "Restableció la contraseña",
    "auth.password_changed": "Cambió la contraseña",
    "auth.email_verified": "Confirmó su correo",
    "auth.account_token_rejected": "Se rechazó un enlace de cuenta",
    "auth.password_change_failed": "Cambio de contraseña fallido",
    "auth.account_email_throttled": "Correos de cuenta limitados por demasiadas solicitudes",
    "auth.change_code_requested": "Solicitó un código de cambio",
    "auth.change_code_rejected": "Código de cambio rechazado",
    "auth.account_deleted": "Eliminó una cuenta",
    "auth.account_deletion_blocked": "Borrado de cuenta bloqueado",
    "auth.google_linked": "Vinculó Google",
    "auth.google_unlinked": "Desvinculó Google",
    "auth.google_rejected": "Acceso con Google rechazado",
} as const satisfies Record<AuditAction, string>;

export const AUDIT_ENTITY_LABELS = {
    expense: "Gasto del hogar",
    participation: "Participación en un gasto",
    settlement: "Liquidación",
    account: "Cuenta",
    movement: "Movimiento",
    installment_purchase: "Compra a plazos",
    user: "Usuario",
    loan: "Préstamo",
    investment: "Inversión",
    shopping_list: "Lista de compras",
    contact: "Contacto",
    personal_debt: "Deuda personal",
    household_debt: "Deuda del hogar",
    recurring_payment: "Pago recurrente",
    user_preferences: "Preferencias",
    auth: "Autenticación",
    access: "Control de acceso",
    security: "Seguridad",
} as const satisfies Record<AuditEntity, string>;

export const AUDIT_OUTCOME_LABELS = {
    success: "Correcto",
    failure: "Fallido",
    denied: "Denegado",
    throttled: "Limitado",
    suppressed: "Suprimido",
} as const satisfies Record<AuditOutcome, string>;

export const AUDIT_REASON_LABELS = {
    insufficient_role: "Rol insuficiente",
    not_owner_or_member: "No es dueño ni miembro",
    policy_rule: "Regla de política",
    unknown_subject: "Usuario desconocido",
    bad_password: "Contraseña incorrecta",
    rate_limited: "Demasiados intentos",
    email_taken: "Correo ya registrado",
    burst_key: "Ráfaga por clave",
    burst_ip: "Ráfaga por IP",
    invalid_token: "Enlace no válido",
} as const satisfies Record<AuditReason, string>;

// Un valor que un servidor más nuevo agregue se muestra tal cual, entre comillas, en lugar de romper la pantalla.
function lookup(table: Readonly<Record<string, string>>, code: string): string {
    return Object.hasOwn(table, code) ? (table[code] ?? `«${code}»`) : `«${code}»`;
}

export const actionLabel = (code: string): string => lookup(AUDIT_ACTION_LABELS, code);
export const entityLabel = (code: string): string => lookup(AUDIT_ENTITY_LABELS, code);
export const reasonLabel = (code: string): string => lookup(AUDIT_REASON_LABELS, code);

export const isAction = (value: string | null): value is AuditAction =>
    value !== null && Object.hasOwn(AUDIT_ACTION_LABELS, value);
export const isEntity = (value: string | null): value is AuditEntity =>
    value !== null && Object.hasOwn(AUDIT_ENTITY_LABELS, value);
export const isOutcome = (value: string | null): value is AuditOutcome =>
    value !== null && Object.hasOwn(AUDIT_OUTCOME_LABELS, value);

export interface ActionGroup {
    entity: string;
    label: string;
    actions: { value: AuditAction; label: string }[];
}

// El prefijo antes del punto es la entidad: el selector agrupa por ella sin una tabla más que mantener.
export const ACTION_GROUPS: readonly ActionGroup[] = (() => {
    const groups = new Map<string, ActionGroup>();
    for (const value of Object.keys(AUDIT_ACTION_LABELS) as AuditAction[]) {
        const entity = value.slice(0, value.indexOf("."));
        const group = groups.get(entity) ?? { entity, label: entityLabel(entity), actions: [] };
        group.actions.push({ value, label: AUDIT_ACTION_LABELS[value] });
        groups.set(entity, group);
    }
    return [...groups.values()];
})();
