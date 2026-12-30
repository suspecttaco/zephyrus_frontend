export { CategoriesApi } from "./categories-api.service";
export { Categories, type CategoriesSnapshot, type CategoriesStatus } from "./categories.service";
export { categoryIcon } from "./category-icon";
export { injectPersonalCategories, PERSONAL_SCOPE } from "./personal-categories";
export {
    archivedLabel,
    awaitingCategory,
    CATEGORIES_LOAD_ERROR,
    CATEGORY_FIELD_TEXTS,
    filterOptions,
    isArchived,
    isCategoryKey,
    isSelectable,
    keptOptions,
    knownCategory,
    matches,
    nameOf,
    resolvedName,
    scopeKey,
    selectOptions,
    UNKNOWN_CATEGORY,
    type Category,
    type CategoryList,
    type CategoryNames,
    type CategoryOption,
    type CategoryScope,
} from "./category-model";
