import { modalLink } from "@app/shared";
import { daysUntil, dueView } from "./recurring-model";

export const confirmModalLink = (paymentId: string, occurrenceDate: string) =>
    modalLink("pago-recurrente", paymentId, "confirmar", { ocurrencia: occurrenceDate });

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const CHIP =
    "min-h-11 whitespace-nowrap rounded-full font-label text-label-lg transition-colors duration-state-change active:scale-[0.98] motion-reduce:active:scale-100";

// Escritorio y móvil difieren en relleno, peso del texto y color del chip inactivo.
export function chipClasses(selected: boolean, phone: boolean): string {
    if (phone) {
        return `${CHIP} px-4 ${FOCUS} ${
            selected
                ? "bg-primary font-semibold text-on-primary"
                : "border border-outline-variant bg-surface font-medium text-on-surface-variant"
        }`;
    }
    return `${CHIP} px-gutter-md ${FOCUS} ${
        selected
            ? "bg-primary text-on-primary"
            : "border border-outline-variant bg-surface text-on-surface hover:bg-surface-container"
    }`;
}

export interface DueChip {
    text: string;
    classes: string;
}

const DESKTOP_BADGE = "inline-flex items-center rounded-full px-gutter-sm py-gutter-xs font-label text-label-md";
const PHONE_BADGE = "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-label-md font-semibold";
const PHONE_BADGE_LARGE =
    "inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-label-md font-semibold";

const DESKTOP_TONES = {
    neutral: "bg-surface-container text-on-surface-variant tabular-nums",
    warning: "bg-warning-container text-on-warning-container",
    error: "bg-error-container text-on-error-container",
} as const;

// Móvil: «Hoy» en secundario, la semana próxima en primario y lo lejano en neutro.
const SOON_DAYS = 7;

// «detail» es la insignia de la ficha: label-sm en escritorio y relleno mayor en móvil.
export function dueChip(date: string, today: string, phone: boolean, size: "list" | "detail" = "list"): DueChip | null {
    const due = dueView(date, today);
    if (due === null) {
        return null;
    }
    if (!phone) {
        const base = size === "detail" ? DESKTOP_BADGE.replace("text-label-md", "text-label-sm") : DESKTOP_BADGE;
        return { text: due.text, classes: `${base} ${DESKTOP_TONES[due.tone]}` };
    }
    const days = daysUntil(date, today);
    const tone =
        due.tone === "error"
            ? DESKTOP_TONES.error
            : days === 0
              ? "bg-secondary-container text-on-secondary-container"
              : days <= SOON_DAYS
                ? "bg-primary-container text-on-primary-container"
                : "bg-surface-container text-on-surface-variant";
    return { text: due.text, classes: `${size === "detail" ? PHONE_BADGE_LARGE : PHONE_BADGE} ${tone}` };
}

const STATUS_BASE =
    "inline-flex items-center gap-gutter-xs rounded-full px-gutter-sm py-gutter-xs font-label text-label-md";

const STATUS_TONES: Record<"neutral" | "info" | "warning" | "success" | "error", string> = {
    neutral: "bg-surface-container text-on-surface-variant",
    info: "bg-surface-container-low text-primary",
    warning: "bg-warning-container text-on-warning-container",
    success: "bg-success-container text-on-success-container",
    error: "bg-error-container text-on-error-container",
};

export function statusClasses(tone: keyof typeof STATUS_TONES): string {
    return `${STATUS_BASE} ${STATUS_TONES[tone]}`;
}
