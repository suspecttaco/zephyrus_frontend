import { parseGlobalFilters, serializeGlobalFilters, type GlobalFilters } from "./all-movements-filters";
import type { ParamSource } from "./movement-filters";

export interface ReturnTarget {
    path: readonly string[];
    queryParams: Readonly<Record<string, string>>;
}

export type MovementOrigin = "inicio" | "movimientos";

// Los filtros viajan como una sola query anidada para no chocar con `tipo` del formulario (tipo de movimiento).
export function originParams(origin: MovementOrigin, filters?: GlobalFilters): Record<string, string> {
    const params: Record<string, string> = { origen: origin };
    const nested = new URLSearchParams();
    for (const [key, value] of Object.entries(filters ? serializeGlobalFilters(filters) : {})) {
        if (value !== null) {
            nested.set(key, value);
        }
    }
    if (origin === "movimientos" && nested.size > 0) {
        params["volver"] = nested.toString();
    }
    return params;
}

export function returnTarget(params: ParamSource): ReturnTarget | null {
    const origin = params.get("origen");
    if (origin === "inicio") {
        return { path: ["/"], queryParams: {} };
    }
    if (origin !== "movimientos") {
        return null;
    }
    const nested = new URLSearchParams(params.get("volver") ?? "");
    const filters = parseGlobalFilters(nested, null);
    const queryParams: Record<string, string> = {};
    for (const [key, value] of Object.entries(serializeGlobalFilters(filters))) {
        if (value !== null) {
            queryParams[key] = value;
        }
    }
    return { path: ["/movimientos"], queryParams };
}
