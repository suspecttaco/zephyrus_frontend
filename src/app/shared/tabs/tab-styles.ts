// Único estilo de pestañas de la app: subrayadas. Bajo 768 px reparten el ancho y el texto puede partirse para no desbordar.
export const TAB_LIST = "flex items-stretch gap-gutter-xs border-b border-outline-variant";

const TAB =
    "inline-flex min-h-11 flex-auto items-center justify-center border-b-2 px-gutter-xs text-center font-label text-label-md " +
    "transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary " +
    "disabled:cursor-not-allowed disabled:opacity-60 md:min-h-9 md:flex-none md:whitespace-nowrap md:px-gutter-md md:text-label-lg";

// «line» en falso deja la línea a un indicador deslizante propio.
export function tabClass(selected: boolean, line = true): string {
    const tone = selected ? "text-primary" : "text-on-surface-variant hover:text-on-surface";
    return `${TAB} ${selected && line ? "border-primary" : "border-transparent"} ${tone}`;
}
