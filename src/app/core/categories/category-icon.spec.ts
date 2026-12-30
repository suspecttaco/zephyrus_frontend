import { householdCategoryId, ownCategoryId } from "./categories-testing";
import { categoryIcon } from "./category-icon";

describe("categoryIcon (F69 R21)", () => {
    it.each([
        [householdCategoryId(1), "shopping_bag"],
        [householdCategoryId(2), "home"],
        [householdCategoryId(3), "receipt_long"],
        [householdCategoryId(4), "directions_car"],
        [householdCategoryId(5), "confirmation_number"],
        [householdCategoryId(6), "health_and_safety"],
        [householdCategoryId(7), "sell"],
        ["GROCERIES", "shopping_bag"],
        ["RENT", "home"],
        ["UTILITIES", "receipt_long"],
        ["TRANSPORT", "directions_car"],
        ["ENTERTAINMENT", "confirmation_number"],
        ["OTHER", "sell"],
        [ownCategoryId(1), "sell"],
        ["constructor", "sell"],
        [undefined, "sell"],
    ])("%s usa %s", (id, icon) => {
        expect(categoryIcon(id)).toBe(icon);
    });
});
