import type { NavItem } from "./nav-items";

function pathOf(url: string): string {
    return url.split(/[?#]/)[0] ?? url;
}

// Inicio y los destinos exactos siguen activos con cualquier query (`?dias=7`), pero no en `/movimientos/nuevo`.
export function itemMatches(item: NavItem, url: string): boolean {
    const path = pathOf(url).replace(/\/+$/, "");
    if (item.also?.some((extra) => path === `/${extra}` || path.startsWith(`/${extra}/`)) === true) {
        return true;
    }
    if (item.query !== undefined) {
        const params = new URLSearchParams(url.split("?")[1]?.split("#")[0] ?? "");
        if (Object.entries(item.query).some(([key, value]) => params.get(key) !== value)) {
            return false;
        }
    }
    const own = `/${item.path}`.replace(/\/+$/, "");
    if (item.path === "" || item.exact === true) {
        return path === own;
    }
    return path === own || path.startsWith(`${own}/`);
}

export interface ActiveState {
    ids: ReadonlySet<string>;
    // Menús de la cabecera con alguna entrada activa; «Seguimiento» cuenta como parte de Hogar.
    menus: ReadonlySet<"pagos" | "hogar">;
    // Pestaña activa de la barra inferior: el id del destino, «hogar» o «more».
    tab: string | null;
}

export function activeIds(items: readonly NavItem[], url: string): ActiveState {
    const active = items.filter((item) => itemMatches(item, url));
    const menus = new Set<"pagos" | "hogar">();
    for (const item of active) {
        if (item.zone === "pagos") {
            menus.add("pagos");
        } else if (item.zone === "hogar" || item.zone === "seguimiento") {
            menus.add("hogar");
        }
    }
    const direct = active.find((item) => item.tab === true && item.zone === "top");
    const inHome = active.some((item) => item.zone === "hogar");
    // «Cortes y pagos» no está en la hoja, pero en móvil se llega a ella desde «Más».
    const inSheet = active.some((item) => item.sheet === true || item.zone === "pagos");
    const tab = direct?.id ?? (inHome ? "household" : inSheet ? "more" : null);
    return { ids: new Set(active.map((item) => item.id)), menus, tab };
}
