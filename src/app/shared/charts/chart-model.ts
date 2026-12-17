export interface ChartSeries {
    id: string;
    label: string;
    valueInCents: number;
    displayValue: string;
    // Porcentaje ya formateado que entrega el llamador desde el servidor: nunca se calcula aquí.
    share?: string;
    detail?: string;
    partial?: boolean;
}

export const MAX_SERIES = 6;
export const OTHER_ID = "other";

export interface DonutSlice {
    series: ChartSeries;
    colorIndex: number;
    start: number;
    end: number;
}

export interface ColumnBar {
    series: ChartSeries;
    index: number;
    x: number;
    y: number;
    width: number;
    height: number;
    labelX: number;
}

export interface DivergingBar {
    series: ChartSeries;
    index: number;
    x: number;
    y: number;
    width: number;
    height: number;
    negative: boolean;
}

export function hasMagnitude(series: readonly ChartSeries[]): boolean {
    return series.some((item) => item.valueInCents !== 0);
}

// Suma entera de centavos de las filas sobrantes; la porción no lleva porcentaje porque el servidor no lo entrega.
export function otherSlice(
    rows: readonly ChartSeries[],
    label: string,
    format: (cents: number) => string,
): ChartSeries {
    const total = rows.reduce((sum, row) => sum + row.valueInCents, 0);
    return { id: OTHER_ID, label, valueInCents: total, displayValue: format(total) };
}

// Con más de seis partes se muestran las cinco mayores y «Otras»: un color y un patrón por serie y nunca más de seis.
export function slicesFor(
    series: readonly ChartSeries[],
    label: string,
    format: (cents: number) => string,
): ChartSeries[] {
    const ordered = series
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => item.valueInCents > 0)
        .sort((a, b) => b.item.valueInCents - a.item.valueInCents || a.index - b.index)
        .map(({ item }) => item);
    if (ordered.length <= MAX_SERIES) {
        return ordered;
    }
    const head = ordered.slice(0, MAX_SERIES - 1);
    return [...head, otherSlice(ordered.slice(MAX_SERIES - 1), label, format)];
}

export function donutGeometry(slices: readonly ChartSeries[]): DonutSlice[] {
    const total = slices.reduce((sum, item) => sum + item.valueInCents, 0);
    let cursor = 0;
    return slices.map((series, colorIndex) => {
        const start = cursor;
        cursor += (series.valueInCents / total) * Math.PI * 2;
        return { series, colorIndex, start, end: colorIndex === slices.length - 1 ? Math.PI * 2 : cursor };
    });
}

function point(cx: number, cy: number, radius: number, angle: number): string {
    return `${(cx + radius * Math.sin(angle)).toFixed(2)} ${(cy - radius * Math.cos(angle)).toFixed(2)}`;
}

function ring(cx: number, cy: number, outer: number, inner: number, start: number, end: number): string {
    const large = end - start > Math.PI ? 1 : 0;
    return (
        `M ${point(cx, cy, outer, start)} A ${String(outer)} ${String(outer)} 0 ${String(large)} 1 ${point(cx, cy, outer, end)} ` +
        `L ${point(cx, cy, inner, end)} A ${String(inner)} ${String(inner)} 0 ${String(large)} 0 ${point(cx, cy, inner, start)} Z`
    );
}

// Un arco de vuelta completa degenera en SVG: la única parte se parte en dos mitades.
export function arcPath(cx: number, cy: number, outer: number, inner: number, start: number, end: number): string {
    if (end - start >= Math.PI * 2 - 1e-6) {
        const mid = start + Math.PI;
        return `${ring(cx, cy, outer, inner, start, mid)} ${ring(cx, cy, outer, inner, mid, end)}`;
    }
    return ring(cx, cy, outer, inner, start, end);
}

export const COLUMN_BOX = { width: 360, height: 190, top: 22, bottom: 28 } as const;

export function columnGeometry(series: readonly ChartSeries[]): ColumnBar[] {
    const max = Math.max(...series.map((item) => item.valueInCents), 0);
    const slot = COLUMN_BOX.width / Math.max(series.length, 1);
    const plot = COLUMN_BOX.height - COLUMN_BOX.top - COLUMN_BOX.bottom;
    return series.map((item, index) => {
        const height = max === 0 ? 0 : (Math.max(item.valueInCents, 0) / max) * plot;
        const width = Math.min(slot * 0.62, 56);
        return {
            series: item,
            index,
            x: index * slot + (slot - width) / 2,
            y: COLUMN_BOX.top + plot - height,
            width,
            height,
            labelX: index * slot + slot / 2,
        };
    });
}

// El valor sobre la columna solo cabe cuando hay pocas: el resto de las cifras vive en la tabla.
export function showColumnValues(count: number): boolean {
    return count <= 7;
}

export const DIVERGING_BOX = { width: 360, row: 46, bar: 12, half: 170 } as const;

export function divergingGeometry(series: readonly ChartSeries[]): DivergingBar[] {
    const reach = Math.max(...series.map((item) => Math.abs(item.valueInCents)), 0);
    const axis = DIVERGING_BOX.width / 2;
    return series.map((item, index) => {
        const width = reach === 0 ? 0 : (Math.abs(item.valueInCents) / reach) * DIVERGING_BOX.half;
        const negative = item.valueInCents < 0;
        return {
            series: item,
            index,
            x: negative ? axis - width : axis,
            y: index * DIVERGING_BOX.row + 24,
            width,
            height: DIVERGING_BOX.bar,
            negative,
        };
    });
}

export type ChartKind = "dona" | "columnas" | "barras";

export function describeChart(kind: ChartKind, series: readonly ChartSeries[]): string {
    const parts = series.map((item) => `${item.label} ${item.share ?? item.displayValue}`).join(", ");
    return `Gráfica de ${kind}. ${parts}.`;
}
