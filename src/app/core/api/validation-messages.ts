export type ValidationRule =
    | "required"
    | "invalid_type"
    | "min_length"
    | "max_length"
    | "min_items"
    | "max_items"
    | "min_value"
    | "max_value"
    | "email"
    | "invalid_format"
    | "invalid_value"
    | "unknown_field"
    | "password_min_bytes"
    | "password_max_bytes"
    | "password_letter"
    | "password_digit"
    | "at_least_one_field"
    | "user_id_or_email"
    | "split_duplicate_user"
    | "month_excludes_range"
    | "range_order"
    | "range_pair"
    | "range_too_long"
    | "pending_excludes_status"
    | "monthly_payment_mismatch"
    | "transfer_destination_invalid"
    | "transfer_category"
    | "duplicate_account"
    | "control_characters"
    | "reserved_domain"
    | "pay_month_forbidden"
    | "pay_month_required"
    | "pay_day_invalid_for_month"
    | "offset_window"
    | "weekly_pay_day"
    | "invalid";

export interface ClassifiedMessage {
    rule: ValidationRule;
    n?: string;
}

export type ValidationText = string | ((n: string) => string);

export interface ValidationMessageSet {
    fields?: Readonly<Record<string, Partial<Record<ValidationRule, ValidationText>>>>;
    fieldFallbacks?: Readonly<Record<string, string>>;
}

export const VALIDATION_FALLBACK = "Revisa este dato.";

export const GENERIC_VALIDATION_MESSAGES: Record<ValidationRule, ValidationText> = {
    required: "Este campo es obligatorio.",
    invalid_type: "El valor no tiene el formato esperado.",
    min_length: (n) => (n === "1" ? "Este campo no puede estar vacío." : `Escribe al menos ${n} caracteres.`),
    max_length: (n) => `Escribe como máximo ${n} caracteres.`,
    min_items: (n) => (n === "1" ? "Agrega al menos un elemento." : `Agrega al menos ${n} elementos.`),
    max_items: (n) => `Agrega como máximo ${n} elementos.`,
    min_value: (n) => `El valor debe ser como mínimo ${n}.`,
    max_value: (n) => `El valor debe ser como máximo ${n}.`,
    email: "Escribe un correo electrónico válido.",
    invalid_format: "El formato no es válido.",
    invalid_value: "Elige una opción válida.",
    unknown_field: "Este dato no se reconoce.",
    password_min_bytes: "La contraseña debe tener al menos 8 caracteres.",
    password_max_bytes: "La contraseña no puede superar 72 bytes (los acentos y emojis ocupan más de uno).",
    password_letter: "La contraseña debe incluir al menos una letra.",
    password_digit: "La contraseña debe incluir al menos un número.",
    at_least_one_field: "Cambia al menos un dato.",
    user_id_or_email: "Indica un correo o elige a una persona.",
    reserved_domain: "Ese dominio de correo está reservado. Usa otro.",
    split_duplicate_user: "Cada persona puede aparecer una sola vez.",
    month_excludes_range: "No combines el mes con un rango de fechas.",
    range_order: "La fecha inicial debe ser anterior a la final.",
    range_pair: "Indica la fecha inicial y la final.",
    range_too_long: "El rango no puede superar 366 días.",
    pending_excludes_status: "No combines «pendientes» con un estado.",
    monthly_payment_mismatch: "La mensualidad debe ser el total entre los meses, redondeado hacia arriba.",
    transfer_destination_invalid: "La cuenta de destino no es válida para este movimiento.",
    transfer_category: "Una transferencia no puede llevar categoría.",
    duplicate_account: "Cada cuenta puede aparecer una sola vez.",
    control_characters: "No uses caracteres de control.",
    pay_month_forbidden: "Solo los pagos anuales llevan mes.",
    pay_month_required: "Indica el mes de un pago anual.",
    pay_day_invalid_for_month: "Ese día no existe en el mes elegido.",
    offset_window: "La ventana de resultados no puede superar 20000 filas; acota el rango de fechas.",
    weekly_pay_day: "Los pagos semanales usan del 1 (lunes) al 7 (domingo).",
    invalid: "Este dato no es válido.",
};

const FIXED_RULES = new Map<string, ValidationRule>([
    ["Required.", "required"],
    ["Invalid type.", "invalid_type"],
    ["Must be a valid email address.", "email"],
    ["Invalid format.", "invalid_format"],
    ["Invalid value.", "invalid_value"],
    ["Unknown field.", "unknown_field"],
    ["The value is invalid.", "invalid"],
    ["Must be at least 8 bytes long.", "password_min_bytes"],
    ["Must be at most 72 bytes long.", "password_max_bytes"],
    ["Must contain at least one letter.", "password_letter"],
    ["Must contain at least one digit.", "password_digit"],
    ["At least one field is required.", "at_least_one_field"],
    ["Provide exactly one of userId or email.", "user_id_or_email"],
    ["This email domain is reserved.", "reserved_domain"],
    ["Each user may appear only once.", "split_duplicate_user"],
    ["Cannot be combined with from or to.", "month_excludes_range"],
    ["Must be earlier than to.", "range_order"],
    ["from and to must be provided together.", "range_pair"],
    ["The range cannot exceed 366 days.", "range_too_long"],
    ["Cannot be combined with status.", "pending_excludes_status"],
    ["Must equal the total amount divided by the installments, rounded up.", "monthly_payment_mismatch"],
    ["The destination account is not valid for this movement.", "transfer_destination_invalid"],
    ["A transfer cannot have a category.", "transfer_category"],
    ["Each account may appear only once.", "duplicate_account"],
    ["Must not contain control characters.", "control_characters"],
    ["Only yearly payments take a month.", "pay_month_forbidden"],
    ["Required for yearly payments.", "pay_month_required"],
    ["The day does not exist in that month.", "pay_day_invalid_for_month"],
    ["The page window cannot exceed 20000 rows; narrow with from and to.", "offset_window"],
    ["Weekly payments use 1 (Monday) to 7 (Sunday).", "weekly_pay_day"],
]);

const BOUND_RULES = {
    least: { characters: "min_length", items: "min_items", value: "min_value" },
    most: { characters: "max_length", items: "max_items", value: "max_value" },
} as const satisfies Record<string, Record<string, ValidationRule>>;

const BOUND_PATTERN = /^Must be at (least|most) (\S+) (characters|items|value)\.$/;

export function classifyValidationMessage(message: string): ClassifiedMessage | null {
    const fixed = FIXED_RULES.get(message);
    if (fixed) {
        return { rule: fixed };
    }
    const match = BOUND_PATTERN.exec(message);
    if (match) {
        const [, bound, n, unit] = match as unknown as [
            string,
            "least" | "most",
            string,
            "characters" | "items" | "value",
        ];
        return { rule: BOUND_RULES[bound][unit], n };
    }
    return null;
}

function resolve(text: ValidationText, n: string): string {
    return typeof text === "function" ? text(n) : text;
}

export function translateValidationMessage(field: string, message: string, set?: ValidationMessageSet): string {
    const classified = classifyValidationMessage(message);
    const n = classified?.n ?? "";
    const fieldTexts = set?.fields && Object.hasOwn(set.fields, field) ? set.fields[field] : undefined;
    if (classified && fieldTexts && Object.hasOwn(fieldTexts, classified.rule)) {
        const text = fieldTexts[classified.rule];
        if (text !== undefined) {
            return resolve(text, n);
        }
    }
    if (!classified || classified.rule === "invalid") {
        const fallbacks = set?.fieldFallbacks;
        if (fallbacks && Object.hasOwn(fallbacks, field)) {
            return fallbacks[field];
        }
    }
    return classified ? resolve(GENERIC_VALIDATION_MESSAGES[classified.rule], n) : VALIDATION_FALLBACK;
}
