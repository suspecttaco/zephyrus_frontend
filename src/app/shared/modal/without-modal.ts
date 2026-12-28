// La ruta auxiliar de los modales no cambia en qué vista está el usuario: el origen sigue siendo la ruta primaria.
export function withoutModal(url: string): string {
    return url.replace(/\([^)]*\)/g, "");
}
