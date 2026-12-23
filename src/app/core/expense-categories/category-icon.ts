const CATEGORY_ICONS: Readonly<Record<string, string>> = {
    Alimentos: "shopping_bag",
    Renta: "home",
    Servicios: "receipt_long",
    Transporte: "directions_car",
    Entretenimiento: "confirmation_number",
    Salud: "health_and_safety",
    Otros: "sell",
};

const DEFAULT_ICON = "sell";

export function categoryIcon(name: string | undefined): string {
    return (name !== undefined && CATEGORY_ICONS[name]) || DEFAULT_ICON;
}
