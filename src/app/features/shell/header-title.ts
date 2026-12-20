import type { NavItem } from "./nav-items";
import { SHELL_TEXTS } from "./shell-texts";

function belongs(item: NavItem, url: string): boolean {
    const path = (url.split(/[?#]/)[0] ?? url).replace(/\/+$/, "");
    const own = `/${item.path}`.replace(/\/+$/, "");
    return item.path === "" ? path === "" : path === own || path.startsWith(`${own}/`);
}

// A diferencia del estado activo, el título también cubre `/movimientos/nuevo`; el destino más específico gana
// para que `/gastos-grupo` no se quede con «Grupo familiar».
export function headerTitle(items: readonly NavItem[], url: string): string {
    const best = items
        .filter((item) => belongs(item, url))
        .reduce<NavItem | null>(
            (found, item) => (found === null || item.path.length > found.path.length ? item : found),
            null,
        );
    return best?.label ?? SHELL_TEXTS.brand;
}
