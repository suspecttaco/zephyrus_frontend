import { waitLabel } from "@app/shared/countdown/countdown";
import { ApiError, type LimitedResource } from "./api-error";

interface LimitText {
    full: (limit: number) => string;
    hint?: string;
}

const LIMIT_TEXTS: Record<LimitedResource, LimitText> = {
    personal_categories: {
        full: (n) => `Llegaste al máximo de ${String(n)} categorías.`,
        hint: "Quita alguna para crear otra.",
    },
    personal_categories_total: {
        full: (n) => `Llegaste al máximo de ${String(n)} categorías propias, contando las archivadas.`,
    },
    household_categories: {
        full: (n) => `El hogar llegó al máximo de ${String(n)} categorías.`,
        hint: "Quita alguna para crear otra.",
    },
    household_categories_total: {
        full: (n) => `El hogar llegó al máximo de ${String(n)} categorías propias, contando las archivadas.`,
    },
    accounts: {
        full: (n) => `Llegaste al máximo de ${String(n)} cuentas.`,
        hint: "Elimina una sin uso para crear otra.",
    },
    households: {
        full: (n) => `Ya perteneces a ${String(n)} hogares, el máximo.`,
        hint: "Sal de uno para crear o unirte a otro.",
    },
    installment_purchases: {
        full: (n) => `Llegaste al máximo de ${String(n)} compras a plazos activas.`,
        hint: "Se libera al terminar o cancelar una.",
    },
    household_members: { full: (n) => `El hogar llegó al máximo de ${String(n)} miembros.` },
    household_invitations: {
        full: (n) => `El hogar llegó al máximo de ${String(n)} invitaciones pendientes.`,
        hint: "Revoca alguna para crear otra.",
    },
    budgets: {
        full: (n) => `El hogar llegó al máximo de ${String(n)} presupuestos vigentes o futuros.`,
        hint: "Se libera cuando termina su periodo.",
    },
    shopping_lists: { full: (n) => `El hogar llegó al máximo de ${String(n)} listas abiertas.` },
    shopping_list_items: {
        full: (n) => `Esta lista llegó al máximo de ${String(n)} productos.`,
        hint: "Anota el resto en otra lista.",
    },
    loans: {
        full: (n) => `El hogar llegó al máximo de ${String(n)} préstamos sin liquidar.`,
        hint: "Se libera al liquidar uno.",
    },
    // La app no ofrece liquidar inversiones: sin pista.
    investments: { full: (n) => `El hogar llegó al máximo de ${String(n)} inversiones activas.` },
    contacts_active: {
        full: (n) => `Llegaste al máximo de ${String(n)} contactos activos.`,
        hint: "Archiva alguno.",
    },
    contacts_total: {
        full: (n) => `Llegaste al máximo de ${String(n)} contactos, contando los archivados.`,
        hint: "Elimina alguno sin historial.",
    },
    recurring_payments: {
        full: (n) => `Llegaste al máximo de ${String(n)} pagos recurrentes.`,
        hint: "Da de baja alguno para crear otro.",
    },
    personal_debts: {
        full: (n) => `Llegaste al máximo de ${String(n)} deudas abiertas.`,
        hint: "Se libera al saldar o anular una.",
    },
    household_debts: {
        full: (n) => `El hogar llegó al máximo de ${String(n)} deudas abiertas.`,
        hint: "Se libera al saldar o anular una.",
    },
    household_debts_per_creditor: {
        full: (n) => `Esa persona llegó al máximo de ${String(n)} deudas por cobrar abiertas en este hogar.`,
    },
    personal_debt_collections: { full: (n) => `Esta deuda llegó al máximo de ${String(n)} cobros.` },
    household_debt_collections: { full: (n) => `Esta deuda llegó al máximo de ${String(n)} cobros.` },
};

const UNKNOWN_LIMIT = "Llegaste a un límite de la aplicación.";
const QUOTA = "Llegaste al máximo de cambios de hoy y no se guardó nada.";

export function isLimitedResource(value: unknown): value is LimitedResource {
    return typeof value === "string" && Object.hasOwn(LIMIT_TEXTS, value);
}

export function limitText(resource: LimitedResource, limit: number): string {
    const { full, hint } = LIMIT_TEXTS[resource];
    return hint === undefined ? full(limit) : `${full(limit)} ${hint}`;
}

export function isLimitRejection(error: unknown): boolean {
    return error instanceof ApiError && (error.code === "limit_reached" || error.code === "write_quota_exceeded");
}

// Lo que un clasificador devuelve ante un tope o el cupo: la escritura no se aplicó y no hay conflicto que explicar.
export interface LimitedFailure {
    kind: "limited";
    error: ApiError;
}

export function limitRejection(error: unknown): string | null {
    if (!(error instanceof ApiError) || !isLimitRejection(error)) {
        return null;
    }
    if (error.code === "write_quota_exceeded") {
        const wait = error.retryAfterSeconds;
        return wait === null
            ? `${QUOTA} Vuelve a intentarlo más tarde.`
            : `${QUOTA} Vuelve a intentarlo en ${waitLabel(wait)}.`;
    }
    const detail = error.details.find((item) => item.resource !== undefined && item.limit !== undefined);
    if (detail?.resource === undefined || detail.limit === undefined) {
        return UNKNOWN_LIMIT;
    }
    return limitText(detail.resource, detail.limit);
}
