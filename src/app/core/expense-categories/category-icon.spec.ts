import { categoryIcon } from "./category-icon";

describe("categoryIcon", () => {
    it.each([
        ["Alimentos", "shopping_bag"],
        ["Renta", "home"],
        ["Servicios", "receipt_long"],
        ["Transporte", "directions_car"],
        ["Entretenimiento", "confirmation_number"],
        ["Salud", "health_and_safety"],
        ["Otros", "sell"],
        ["Mascotas", "sell"],
        [undefined, "sell"],
    ])("%s → %s", (name, icon) => {
        expect(categoryIcon(name)).toBe(icon);
    });
});
