export const BACKEND_FIXED_MESSAGES: readonly string[] = [
    "Required.",
    "Invalid type.",
    "Must be a valid email address.",
    "This email domain is reserved.",
    "Invalid format.",
    "Invalid value.",
    "Unknown field.",
    "The value is invalid.",
    "Must be at least 8 bytes long.",
    "Must be at most 72 bytes long.",
    "Must contain at least one letter.",
    "Must contain at least one digit.",
    "At least one field is required.",
    "Provide exactly one of userId or email.",
    "Each user may appear only once.",
    "Cannot be combined with from or to.",
    "Must be earlier than to.",
    "from and to must be provided together.",
    "The range cannot exceed 366 days.",
    "Cannot be combined with status.",
    "Must equal the total amount divided by the installments, rounded up.",
    "The destination account is not valid for this movement.",
    "A transfer cannot have a category.",
    "Each account may appear only once.",
    "Must not contain control characters.",
    "Only yearly payments take a month.",
    "Required for yearly payments.",
    "The day does not exist in that month.",
    "The page window cannot exceed 20000 rows; narrow with from and to.",
    "Weekly payments use 1 (Monday) to 7 (Sunday).",
];

export const BACKEND_EXPENSE_REJECTION_MESSAGES: Readonly<Record<string, string>> = {
    split_mismatch: "The shares do not add up to the required total.",
    unknown_category: "The category does not exist.",
    not_a_member: "The user is not a member of the household.",
    group_deleted: "The household does not exist or was deleted.",
    unknown_shopping_list: "The shopping list does not exist in this household.",
    split_required: "Changing the amount requires a new split.",
    share_below_minimum: "Every share must be at least one cent.",
    category_archived: "The category is archived.",
};

export const BACKEND_BOUND_TEMPLATES: readonly string[] = [
    "Must be at least {n} {unit}.",
    "Must be at most {n} {unit}.",
];

export const BACKEND_BOUND_UNITS: readonly string[] = ["characters", "items", "value"];

export const SAMPLE_BOUNDS: readonly string[] = [
    "0",
    "1",
    "2",
    "8",
    "10",
    "72",
    "100",
    "254",
    "366",
    "1000000",
    "0.01",
];

export function expandBackendMessages(): string[] {
    const bounded = BACKEND_BOUND_TEMPLATES.flatMap((template) =>
        BACKEND_BOUND_UNITS.flatMap((unit) =>
            SAMPLE_BOUNDS.map((n) => template.replace("{n}", n).replace("{unit}", unit)),
        ),
    );
    return [...BACKEND_FIXED_MESSAGES, ...bounded];
}

export const BACKEND_INSTALLMENT_RESCHEDULE_MESSAGES: readonly string[] = [
    "the card has no cut-off day",
    "the charged installments cannot be identified",
    "the purchase has advanced installments",
    "the purchase is cancelled",
];
