const SOURCE_ROOTS = new Set(["body", "query", "params"]);
const FORBIDDEN = new Set(["__proto__", "constructor", "prototype"]);

export function splitFieldPath(field: string): string[] | null {
    if (field === "" || SOURCE_ROOTS.has(field)) {
        return null;
    }
    const segments = field.replace(/\[(\d+)\]/g, ".$1").split(".");
    if (segments.some((segment) => segment === "" || FORBIDDEN.has(segment))) {
        return null;
    }
    return segments;
}
