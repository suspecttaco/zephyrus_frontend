import type { ParamMap } from "@angular/router";
import { isCivilDate } from "@app/shared";
import { isAction, isEntity, isOutcome, type AuditAction, type AuditEntity, type AuditOutcome } from "./audit-texts";

export type AuditPeriod = "todo" | "hoy" | "7d" | "30d" | "rango";
export type AuditOrder = "recientes" | "antiguas";

export interface AuditFilters {
    actor: string | null;
    action: AuditAction | null;
    entity: AuditEntity | null;
    entityId: string | null;
    outcome: AuditOutcome | null;
    period: AuditPeriod;
    from: string;
    to: string;
    order: AuditOrder;
    page: number;
}

const PAGE = /^[1-9]\d{0,3}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERIODS: readonly AuditPeriod[] = ["todo", "hoy", "7d", "30d", "rango"];

export const EMPTY_FILTERS: AuditFilters = {
    actor: null,
    action: null,
    entity: null,
    entityId: null,
    outcome: null,
    period: "todo",
    from: "",
    to: "",
    order: "recientes",
    page: 1,
};

export function isUuid(value: string | null): value is string {
    return value !== null && UUID.test(value);
}

export function parseAuditParams(params: Pick<ParamMap, "get">): AuditFilters {
    const actor = params.get("actor");
    const action = params.get("accion");
    const entity = params.get("entidad");
    const entityId = params.get("entidadId");
    const outcome = params.get("resultado");
    const rawPeriod = params.get("periodo");
    const period = PERIODS.find((candidate) => candidate === rawPeriod && candidate !== "todo") ?? "todo";
    const from = params.get("desde");
    const to = params.get("hasta");
    const page = params.get("pagina");
    return {
        actor: isUuid(actor) ? actor : null,
        action: isAction(action) ? action : null,
        entity: isEntity(entity) ? entity : null,
        entityId: isUuid(entityId) ? entityId : null,
        outcome: isOutcome(outcome) ? outcome : null,
        period,
        from: period === "rango" && from !== null && isCivilDate(from) ? from : "",
        to: period === "rango" && to !== null && isCivilDate(to) ? to : "",
        order: params.get("orden") === "antiguas" ? "antiguas" : "recientes",
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
    };
}

export function serializeAuditParams(filters: AuditFilters): Record<string, string | null> {
    const range = filters.period === "rango";
    return {
        actor: filters.actor,
        accion: filters.action,
        entidad: filters.entity,
        entidadId: filters.entityId,
        resultado: filters.outcome,
        periodo: filters.period === "todo" ? null : filters.period,
        desde: range && filters.from !== "" ? filters.from : null,
        hasta: range && filters.to !== "" ? filters.to : null,
        orden: filters.order === "antiguas" ? "antiguas" : null,
        pagina: filters.page > 1 ? String(filters.page) : null,
    };
}

export function hasActiveFilters(filters: AuditFilters): boolean {
    return (
        filters.actor !== null ||
        filters.action !== null ||
        filters.entity !== null ||
        filters.entityId !== null ||
        filters.outcome !== null ||
        filters.period !== "todo"
    );
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}
