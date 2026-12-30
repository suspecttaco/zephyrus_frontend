export type ProgressState = "normal" | "warning" | "exceeded";

export const WARNING_THRESHOLD = 80;

export const PROGRESS_META = {
    normal: { icon: "check_circle", label: "Dentro del presupuesto", variant: "normal" },
    warning: { icon: "warning", label: "Cerca del límite", variant: "warning" },
    exceeded: { icon: "error", label: "Excedido", variant: "exceeded" },
} as const satisfies Record<ProgressState, { icon: string; label: string; variant: ProgressState }>;

// `exceeded` lo decide el servidor; el único umbral propio es el 80 % del brief, que solo cambia el color.
export function progressState(row: { usedPercent: number; exceeded: boolean }): ProgressState {
    if (row.exceeded) {
        return "exceeded";
    }
    return row.usedPercent >= WARNING_THRESHOLD ? "warning" : "normal";
}
