const household = (index: number) => `c0000000-0000-4000-8000-00000000000${String(index)}`;

const CATEGORY_ICONS: Readonly<Record<string, string>> = {
    [household(1)]: "shopping_bag",
    [household(2)]: "home",
    [household(3)]: "receipt_long",
    [household(4)]: "directions_car",
    [household(5)]: "confirmation_number",
    [household(6)]: "health_and_safety",
    [household(7)]: "sell",
    GROCERIES: "shopping_bag",
    RENT: "home",
    UTILITIES: "receipt_long",
    TRANSPORT: "directions_car",
    ENTERTAINMENT: "confirmation_number",
    OTHER: "sell",
};

const DEFAULT_ICON = "sell";

export function categoryIcon(id: string | null | undefined): string {
    return id && Object.hasOwn(CATEGORY_ICONS, id) ? CATEGORY_ICONS[id] : DEFAULT_ICON;
}
