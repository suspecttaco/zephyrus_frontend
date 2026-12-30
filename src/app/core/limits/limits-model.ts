import { limitText, type LimitedResource } from "@app/core/api";
import { waitLabel } from "@app/shared/countdown/countdown";

export interface ResourceUsage {
    resource: LimitedResource;
    used: number;
    limit: number;
}

export interface WritesUsage {
    used: number;
    limit: number;
    resetInSeconds: number;
}

export interface LimitNotice {
    tone: "warning" | "error";
    text: string;
}

const HOUSEHOLD_RESOURCES: readonly LimitedResource[] = [
    "household_members",
    "household_invitations",
    "budgets",
    "shopping_lists",
    "loans",
    "investments",
    "household_debts",
    "household_categories",
    "household_categories_total",
];

export function isHouseholdResource(resource: LimitedResource): boolean {
    return HOUSEHOLD_RESOURCES.includes(resource);
}

const NAMES: Partial<Record<LimitedResource, string>> = {
    personal_categories: "categorías",
    personal_categories_total: "categorías propias, contando las archivadas",
    household_categories: "categorías en este hogar",
    household_categories_total: "categorías propias en este hogar, contando las archivadas",
    accounts: "cuentas",
    households: "hogares",
    installment_purchases: "compras a plazos activas",
    household_members: "miembros en este hogar",
    household_invitations: "invitaciones pendientes",
    budgets: "presupuestos vigentes o futuros",
    shopping_lists: "listas abiertas",
    loans: "préstamos sin liquidar",
    investments: "inversiones activas",
    contacts_active: "contactos activos",
    contacts_total: "contactos, contando los archivados",
    recurring_payments: "pagos recurrentes",
    personal_debts: "deudas abiertas",
    household_debts: "deudas abiertas en este hogar",
};

// Aritmética entera: 0.8 en coma flotante puede correr el umbral.
function isNear(used: number, limit: number): boolean {
    return used >= Math.ceil((limit * 4) / 5);
}

// Con varios recursos manda el que esté más cerca de su tope.
export function closestUsage(
    usages: readonly ResourceUsage[],
    wanted: readonly LimitedResource[],
): ResourceUsage | null {
    return usages
        .filter((usage) => wanted.includes(usage.resource))
        .reduce<ResourceUsage | null>(
            (found, usage) => (found === null || usage.used / usage.limit > found.used / found.limit ? usage : found),
            null,
        );
}

export function resourceNotice(usage: ResourceUsage | null): LimitNotice | null {
    if (usage === null || !isNear(usage.used, usage.limit)) {
        return null;
    }
    const { resource, used, limit } = usage;
    if (used >= limit) {
        return { tone: "error", text: limitText(resource, limit) };
    }
    const left = limit - used;
    return {
        tone: "warning",
        text: `${String(used)} de ${String(limit)} ${NAMES[resource] ?? "registros"}. ${left === 1 ? "Queda" : "Quedan"} ${String(left)}.`,
    };
}

export function writesNotice(writes: WritesUsage | null): LimitNotice | null {
    if (writes === null || !isNear(writes.used, writes.limit)) {
        return null;
    }
    if (writes.used >= writes.limit) {
        const when = writes.resetInSeconds > 0 ? `en ${waitLabel(writes.resetInSeconds)}` : "más tarde";
        return { tone: "error", text: `Llegaste al máximo de cambios de hoy. Podrás guardar ${when}.` };
    }
    return { tone: "warning", text: `Hoy llevas ${String(writes.used)} de ${String(writes.limit)} cambios.` };
}
