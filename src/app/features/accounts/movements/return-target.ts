import { parseGlobalFilters, serializeGlobalFilters } from "./all-movements-filters";
import type { ParamSource } from "./movement-filters";

export interface ReturnTarget {
    path: readonly string[];
    queryParams: Readonly<Record<string, string>>;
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
