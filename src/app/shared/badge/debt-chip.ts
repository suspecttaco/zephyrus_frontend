export type DebtChipSize = "row" | "detail";
type Tone = "neutral" | "info" | "warning" | "success" | "error";

const CHIP =
    "zx-surface-in inline-flex w-fit items-center gap-1 rounded-full font-label transition-colors duration-state-change";

// El mockup pinta «Activa» en `primary-container` en la fila y en el detalle; el resto de estados conserva su tono.
const TONES: Record<Tone, string> = {
    neutral: "bg-surface-container text-on-surface-variant",
    info: "bg-primary-container text-on-primary-container",
    warning: "bg-warning-container text-on-warning-container",
    success: "bg-success-container text-on-success-container",
    error: "bg-error-container text-on-error-container",
};

const SIZES: Record<DebtChipSize, string> = {
    row: "px-gutter-sm py-0.5 text-label-sm",
    detail: "px-gutter-sm py-1 text-label-md",
};

export function debtChipClasses(tone: Tone, size: DebtChipSize): string {
    return `${CHIP} ${SIZES[size]} ${TONES[tone]}`;
}
