import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { describeChart, otherSlice, slicesFor, type ChartSeries } from "./chart-model";
import { ColumnChartComponent } from "./column-chart.component";
import { DivergingBarChartComponent } from "./diverging-bar-chart.component";
import { DonutChartComponent } from "./donut-chart.component";

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

function row(id: string, cents: number, extra: Partial<ChartSeries> = {}): ChartSeries {
    return { id, label: id, valueInCents: cents, displayValue: money(cents), ...extra };
}

describe("modelo de gráficas", () => {
    it("otherSlice suma enteros en centavos sin inventar un porcentaje", () => {
        const other = otherSlice([row("a", 10_001), row("b", 5), row("c", 2)], "Otras", money);
        expect(other).toMatchObject({ id: "other", label: "Otras", valueInCents: 10_008, displayValue: "$100.08" });
        expect(other.share).toBeUndefined();
    });

    it("con seis partes o menos no hay «Otras» y se ordena de mayor a menor", () => {
        const slices = slicesFor([row("a", 1), row("b", 3), row("c", 2)], "Otras", money);
        expect(slices.map((s) => s.id)).toEqual(["b", "c", "a"]);
    });

    it("con ocho partes quedan cinco más «Otras» y la suma se conserva", () => {
        const rows = Array.from({ length: 8 }, (_, i) => row(`s${String(i)}`, (8 - i) * 100));
        const slices = slicesFor(rows, "Otras", money);
        expect(slices).toHaveLength(6);
        expect(slices[5]?.id).toBe("other");
        expect(slices[5]?.valueInCents).toBe(300 + 200 + 100);
        expect(slices.reduce((sum, s) => sum + s.valueInCents, 0)).toBe(3600);
    });

    it("el resumen usa el porcentaje de entrada si lo hay y el valor si no", () => {
        expect(describeChart("dona", [row("Alimentos", 7788, { share: "77.9 %" }), row("Servicios", 100)])).toBe(
            "Gráfica de dona. Alimentos 77.9 %, Servicios $1.00.",
        );
    });
});

@Component({
    imports: [DonutChartComponent, ColumnChartComponent, DivergingBarChartComponent],
    template: `
        <zx-donut-chart title="Por categoría" [series]="donut()" [valueFormatter]="fmt" center="$100.00" />
        <zx-column-chart title="Gasto por mes" [series]="columns()" [valueFormatter]="fmt" nameHeader="Mes" />
        <zx-diverging-bar-chart title="Saldos" [series]="nets()" [valueFormatter]="fmt" nameHeader="Miembro" />
    `,
})
class HostComponent {
    readonly fmt = money;
    readonly donut = signal<ChartSeries[]>([
        row("Alimentos", 7788, { share: "77.9 %" }),
        row("Servicios", 2212, { share: "22.1 %" }),
    ]);
    readonly columns = signal<ChartSeries[]>([
        row("jul", 0),
        row("ago", 5000, { share: "—" }),
        row("dic", 9000, { partial: true }),
    ]);
    readonly nets = signal<ChartSeries[]>([row("Ana", 12_300), row("Luis", -12_300)]);
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        host: fixture.componentInstance,
        el,
        donut: () => query(el, "zx-donut-chart"),
        columns: () => query(el, "zx-column-chart"),
        bars: () => query(el, "zx-diverging-bar-chart"),
    };
}

const cells = (root: HTMLElement) =>
    [...root.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent.trim()));

describe("gráficas accesibles", () => {
    it("cada una es un figure con figcaption visible y un svg con rol img, nombre y descripción", () => {
        const { el } = setup();
        for (const selector of ["zx-donut-chart", "zx-column-chart", "zx-diverging-bar-chart"]) {
            const chart = query(el, selector);
            expect(chart.querySelector("figure > * figcaption, figure > figcaption")).not.toBeNull();
            const svg = query(chart, "svg[role='img']");
            const title = chart.querySelector(`#${svg.getAttribute("aria-labelledby") ?? "-"}`);
            const description = chart.querySelector(`#${svg.getAttribute("aria-describedby") ?? "-"}`);
            expect(title?.textContent.trim()).not.toBe("");
            expect(description?.textContent).toMatch(/^Gráfica de /);
            expect(svg.getAttribute("focusable")).toBe("false");
            expect(svg.getAttribute("tabindex")).toBeNull();
        }
    });

    it("la dona describe las partes con el porcentaje de entrada y su tabla repite los mismos valores", () => {
        const { donut } = setup();
        expect(query(donut(), "[data-testid='chart-description']").textContent).toBe(
            "Gráfica de dona. Alimentos 77.9 %, Servicios 22.1 %.",
        );
        expect(cells(donut())).toEqual([
            ["Alimentos", "$77.88", "77.9 %"],
            ["Servicios", "$22.12", "22.1 %"],
        ]);
        expect(query(donut(), "caption").textContent.trim()).toBe("Por categoría");
        expect(donut().querySelectorAll("th[scope='col']").length).toBe(3);
    });

    it("cada serie de la dona usa un patrón distinto con fill url(#…)", () => {
        const { donut, host, fixture } = setup();
        host.donut.set(Array.from({ length: 6 }, (_, i) => row(`s${String(i)}`, 100 * (i + 1))));
        fixture.detectChanges();
        const fills = [...donut().querySelectorAll("[data-testid='chart-slice']")].map((p) => p.getAttribute("fill"));
        expect(fills).toHaveLength(6);
        expect(new Set(fills).size).toBe(6);
        for (const fill of fills) {
            expect(fill).toMatch(/^url\(#zx-chart-\d+-p\d\)$/);
            const id = /#(.+)\)/.exec(fill ?? "")?.[1] ?? "";
            expect(donut().querySelector(`pattern[id='${id}']`)).not.toBeNull();
        }
    });

    it("con ocho series la dona agrupa «Otras» y la tabla lista todas las filas", () => {
        const { donut, host, fixture } = setup();
        host.donut.set(Array.from({ length: 8 }, (_, i) => row(`c${String(i)}`, (8 - i) * 100)));
        fixture.detectChanges();
        expect(donut().querySelectorAll("[data-testid='chart-slice']")).toHaveLength(6);
        expect(query(donut(), "[data-testid='chart-description']").textContent).toContain("Otras $6.00");
        expect(donut().querySelectorAll("tbody tr")).toHaveLength(8);
    });

    it("una sola serie dibuja un anillo completo y todo en 0 no dibuja nada", () => {
        const { donut, host, fixture } = setup();
        host.donut.set([row("Único", 500, { share: "100 %" })]);
        fixture.detectChanges();
        expect(donut().querySelectorAll("[data-testid='chart-slice']")).toHaveLength(1);
        host.donut.set([row("a", 0), row("b", 0)]);
        fixture.detectChanges();
        expect(donut().querySelector("svg")).toBeNull();
        expect(query(donut(), "[data-testid='chart-empty']").textContent).toContain("Sin datos");
    });

    it("una serie con valor 0 queda en la tabla sin parte en la dona", () => {
        const { donut, host, fixture } = setup();
        host.donut.set([row("Con gasto", 500), row("Sin gasto", 0)]);
        fixture.detectChanges();
        expect(donut().querySelectorAll("[data-testid='chart-slice']")).toHaveLength(1);
        expect(donut().querySelectorAll("tbody tr")).toHaveLength(2);
    });

    it("las columnas mantienen el orden, muestran valor y etiqueta, y marcan el mes parcial con trama", () => {
        const { columns } = setup();
        expect(cells(columns()).map((r) => r[0])).toEqual(["jul", "ago", "dic"]);
        const texts = [...columns().querySelectorAll("svg text")].map((t) => t.textContent.trim());
        expect(texts).toEqual(expect.arrayContaining(["$50.00", "$90.00", "jul", "ago", "dic"]));
        const fills = [...columns().querySelectorAll("[data-testid='chart-bar'] rect")].map((r) =>
            r.getAttribute("fill"),
        );
        expect(fills[2]).toMatch(/^url\(#/);
        expect(fills[1]).toBe("var(--zx-chart-1)");
    });

    it("las columnas con todo en 0 no se dibujan y la altura sale de enteros", () => {
        const { columns, host, fixture } = setup();
        const heights = [...columns().querySelectorAll("[data-testid='chart-bar'] rect")].map((r) =>
            Number(r.getAttribute("height")),
        );
        expect(heights[0]).toBe(0);
        expect(heights[2]).toBeGreaterThan(heights[1] ?? 0);
        host.columns.set([row("jul", 0)]);
        fixture.detectChanges();
        expect(columns().querySelector("svg")).toBeNull();
    });

    it("con muchas columnas el valor sobre la barra se omite y queda en la tabla", () => {
        const { columns, host, fixture } = setup();
        host.columns.set(Array.from({ length: 12 }, (_, i) => row(`m${String(i)}`, (i + 1) * 100)));
        fixture.detectChanges();
        expect([...columns().querySelectorAll("svg text")].some((t) => t.textContent.trim() === "$12.00")).toBe(false);
        expect(cells(columns())[11]?.[1]).toBe("$12.00");
    });

    it("las barras divergentes ponen el positivo a la derecha del eje y el negativo a la izquierda con trama", () => {
        const { bars } = setup();
        const axis = Number(query(bars(), "[data-testid='chart-axis']").getAttribute("x1"));
        const [positive, negative] = [...bars().querySelectorAll("[data-testid='chart-bar']")];
        expect(Number(positive.getAttribute("x"))).toBe(axis);
        const width = Number(negative.getAttribute("width"));
        expect(Number(negative.getAttribute("x"))).toBeCloseTo(axis - width);
        expect(negative.getAttribute("fill")).toMatch(/^url\(#/);
        expect(positive.getAttribute("fill")).toBe("var(--zx-success)");
        expect(cells(bars())).toEqual([
            ["Ana", "$123.00"],
            ["Luis", "$-123.00"],
        ]);
    });

    it("las divergentes conservan el orden recibido y con todo en 0 no dibujan", () => {
        const { bars, host, fixture } = setup();
        host.nets.set([row("Ana", 0), row("Luis", 0)]);
        fixture.detectChanges();
        expect(bars().querySelector("svg")).toBeNull();
        expect(cells(bars()).map((r) => r[0])).toEqual(["Ana", "Luis"]);
    });

    it("la entrada solo usa clases de opacity y transform; ninguna anima width, height ni stroke-dashoffset", () => {
        const { el } = setup();
        const animated = [...el.querySelectorAll("[class*='zx-chart-']")];
        expect(animated.length).toBeGreaterThan(0);
        for (const node of animated) {
            expect(node.getAttribute("class")).toMatch(/zx-chart-(in|grow-x|grow-y)/);
            expect(node.getAttribute("class")).not.toMatch(/transition-\[(width|height)\]/);
            expect(node.getAttribute("style") ?? "").not.toMatch(/dashoffset|transition/);
        }
    });

    it("la tabla es parte del DOM con encabezados de columna y de fila", () => {
        const { el } = setup();
        expect(el.querySelectorAll("table").length).toBe(3);
        expect(el.querySelectorAll("tbody th[scope='row']").length).toBe(7);
    });
});
