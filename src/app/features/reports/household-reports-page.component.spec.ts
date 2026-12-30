import { HttpHeaders } from "@angular/common/http";
import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { GROUP_ID } from "@app/core/groups/group-fixtures";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { analyticsReport, balanceReport, distributionReport } from "./reports-fixtures";
import {
    answer,
    byTestId,
    EXPORT_URL,
    flushGroups,
    GROUPS_URL,
    open,
    params,
    REPORT_URLS,
    must,
    resetBody,
    settle,
    setup,
    text,
    toastMessages,
    type Env,
    type Replies,
    type Table,
} from "./reports-testing";

const reportsTable = (): Table => ({
    balance: { url: REPORT_URLS.balance, fallback: { data: balanceReport() } },
    distribucion: { url: REPORT_URLS.distribucion, fallback: { data: distributionReport() } },
    analitica: { url: REPORT_URLS.analitica, fallback: { data: analyticsReport() } },
});

const openReports = (url = "/reportes-hogar", replies: Replies = {}, options = {}) =>
    open(url, reportsTable(), options, replies);

const requestsTo = (env: Pick<Env, "http">, url: string) => env.http.match((r) => r.url === url);
const tab = (env: Pick<Env, "el">, label: string) =>
    must([...env.el.querySelectorAll<HTMLElement>("[role='tab']")].find((t) => text(t) === label));
const tabLabels = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("[role='tab']")].map((t) => text(t));

afterEach(() => {
    resetBody();
});

describe("Reportes del hogar: marco, periodo y pestañas (R2, R17)", () => {
    it("abre en Balance, con las tres vistas del hogar y sin pedir nada personal", async () => {
        const env = await openReports();
        expect(tabLabels(env)).toEqual(["Presupuestos", "Reportes del hogar", "Balance", "Distribución", "Analítica"]);
        expect(text(env.el.querySelector("h1"))).toBe("Reportes del hogar");
        expect(params(must(must(env.seen["balance"])[0]))).toEqual({ grupo: GROUP_ID, mes: "2026-12" });
        expect(env.urls.filter((url) => url.includes("/reportes/mensual") || url.includes("/personal/"))).toEqual([]);
        expect(env.router.url).toBe("/reportes-hogar");
    });

    it("cabecera con vuelta al grupo, hogar, ayuda, «Actualizar» y la pestaña activa", async () => {
        const env = await openReports();
        expect(byTestId(env, "back-to-group")?.getAttribute("href")).toBe(`/grupo/${GROUP_ID}`);
        expect(text(byTestId(env, "kicker"))).toMatch(/^Hogar · \S/);
        expect(text(byTestId(env, "help"))).toBe("Cifras del hogar, con gráficas y exportación del informe.");
        expect(text(byTestId(env, "refresh"))).toBe("Actualizar");
        expect(byTestId(env, "section-tab-reports")?.getAttribute("aria-selected")).toBe("true");
        expect([...env.el.querySelectorAll("[role='tablist']")].map((l) => l.getAttribute("aria-label"))).toEqual([
            "Vistas de presupuestos y reportes",
            "Tipo de reporte",
        ]);
    });

    it("admite vista, periodo y mes en la dirección y normaliza una vista ajena a la de por defecto", async () => {
        const deep = await openReports("/reportes-hogar?vista=distribucion&mes=2026-09");
        expect(params(must(must(deep.seen["distribucion"])[0]))).toEqual({ grupo: GROUP_ID, mes: "2026-09" });
        resetBody();
        const foreign = await openReports("/reportes-hogar?vista=mensual");
        expect(foreign.router.url).toBe("/reportes-hogar");
        expect(foreign.el.querySelectorAll("zx-report-balance")).toHaveLength(1);
    });

    it("cambiar de pestaña conserva el periodo, escribe vista en la URL y pide solo la nueva", async () => {
        const env = await openReports("/reportes-hogar?periodo=6m");
        tab(env, "Distribución").click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/reportes-hogar?periodo=6m&vista=distribucion");
        const [request] = requestsTo(env, REPORT_URLS.distribucion);
        expect(params(must(request))).toEqual({
            grupo: GROUP_ID,
            from: "2026-07-01T00:00:00-06:00",
            to: "2027-01-01T00:00:00-06:00",
        });
        must(request).flush({ data: distributionReport() });
        await settle(env.fixture);
        tab(env, "Balance").click();
        await settle(env.fixture);
        expect(requestsTo(env, REPORT_URLS.balance)).toHaveLength(0);
    });

    it.each([
        ["3m", "2026-10-01T00:00:00-06:00"],
        ["6m", "2026-07-01T00:00:00-06:00"],
        ["12m", "2026-01-01T00:00:00-06:00"],
    ])("«Últimos %s» manda from y to explícitos con -06:00 y nunca una consulta sin periodo", async (period, from) => {
        const env = await openReports(`/reportes-hogar?vista=analitica&periodo=${period}`);
        const query = params(must(must(env.seen["analitica"])[0]));
        expect(query).toEqual({ grupo: GROUP_ID, from, to: "2027-01-01T00:00:00-06:00" });
        for (const request of env.urls) {
            if (request.includes("/reportes/")) {
                expect(request).toMatch(/[?&](mes|from)=/);
            }
        }
    });

    it("cambiar de periodo con los chips actualiza la URL y repite la consulta de la vista", async () => {
        const env = await openReports();
        const chip = must(
            [...env.el.querySelectorAll("zx-chip-group button")].find((b) => text(b) === "Últimos 3 meses"),
        );
        (chip as HTMLElement).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/reportes-hogar?periodo=3m");
        expect(requestsTo(env, REPORT_URLS.balance)).toHaveLength(1);
        expect(env.el.querySelector("zx-month-stepper")).toBeNull();
    });

    it("pulsar «Mes» estando en otro mes vuelve al mes actual", async () => {
        const env = await openReports("/reportes-hogar?mes=2026-09");
        const chip = must(
            [...env.el.querySelectorAll<HTMLElement>("zx-chip-group button")].find((b) => text(b) === "Mes"),
        );
        chip.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/reportes-hogar");
    });

    it("el periodo efectivo sale de la respuesta y la hora de asOf o de la respuesta", async () => {
        const env = await openReports("/reportes-hogar?vista=analitica&periodo=6m");
        expect(text(byTestId(env, "effective-period"))).toContain("julio – diciembre de 2026");
        expect(text(byTestId(env, "updated-at"))).toMatch(/^Actualizado a las \d{2}:\d{2}$/);
        expect(byTestId(env, "updated-at")?.getAttribute("aria-live")).toBe("polite");
    });

    it("«Actualizar» repite solo la vista visible y conserva lo mostrado", async () => {
        const env = await openReports();
        must(byTestId(env, "refresh")).click();
        await settle(env.fixture);
        expect(env.el.querySelectorAll("zx-report-balance")).toHaveLength(1);
        expect(requestsTo(env, REPORT_URLS.balance)).toHaveLength(1);
        expect(requestsTo(env, REPORT_URLS.distribucion)).toHaveLength(0);
    });

    it("no se recarga solo ante una señal de balance", async () => {
        const env = await openReports();
        vi.useFakeTimers();
        try {
            env.realtime.emit(REAL_MESSAGES.balanceChanged);
            vi.advanceTimersByTime(2000);
            expect(requestsTo(env, REPORT_URLS.balance)).toHaveLength(0);
        } finally {
            vi.useRealTimers();
        }
    });

    it("periodo y exportación en una sola tarjeta, sin «Este mes»", async () => {
        const env = await openReports("/reportes-hogar?mes=2026-10");
        const card = must(env.el.querySelector("section[aria-label='Periodo y exportación']"));
        expect(card.querySelectorAll("zx-chip-group button")).toHaveLength(4);
        expect(card.querySelector("[data-testid='month-today']")).toBeNull();
        expect(text(card.querySelector("[data-testid='export-note']"))).toBe(
            "Incluye solo datos del hogar, no tus cuentas personales.",
        );
        expect(card.querySelector("[data-testid='updated-at']")).not.toBeNull();
    });

    it("errores por código con su texto y sin reintento donde no sirve", async () => {
        const tooLarge = await openReports("/reportes-hogar", {
            balance: { fail: 422, code: "unprocessable_entity" },
        });
        expect(text(tooLarge.el)).toContain("Hay demasiados datos para este periodo. Elige un periodo más corto.");
        resetBody();
        const busy = await openReports("/reportes-hogar", {
            balance: { fail: 503, code: "service_unavailable", headers: { "Retry-After": "7" } },
        });
        expect(text(busy.el)).toContain("Inténtalo de nuevo en 7 segundos.");
        resetBody();
        const timeout = await openReports("/reportes-hogar", { balance: { fail: 504, code: "gateway_timeout" } });
        expect(text(timeout.el)).toContain("El informe tardó demasiado. Inténtalo con un periodo más corto.");
        expect([...timeout.el.querySelectorAll("button")].some((b) => text(b) === "Reintentar")).toBe(true);
    });
});

describe("Reportes del hogar: sin hogar, 403 y lista de hogares (R8, R11, R12)", () => {
    const expectNoHouse = (env: Pick<Env, "el">) => {
        expect(text(env.el)).toContain("Todavía no tienes un hogar");
        expect([...env.el.querySelectorAll("a")].find((a) => text(a) === "Ir a Grupo familiar")).toBeTruthy();
        expect(env.el.querySelector("zx-period-picker")).toBeNull();
        expect(env.el.querySelector("zx-export-actions")).toBeNull();
        expect(byTestId(env, "refresh")).toBeNull();
        expect(tabLabels(env)).toEqual(["Presupuestos", "Reportes del hogar"]);
    };

    it("sin hogar ofrece crear uno, sin periodo ni exportación", async () => {
        const env = await setup({ url: "/reportes-hogar" });
        await flushGroups(env, []);
        expectNoHouse(env);
        expect(env.urls.filter((url) => url.includes("/reportes/"))).toEqual([]);
    });

    it("un 403 retira el hogar y deja el estado sin hogar", async () => {
        const env = await openReports("/reportes-hogar", { balance: { fail: 403, code: "forbidden" } });
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
        expectNoHouse(env);
    });

    it("si la lista de hogares falla muestra error con reintento, no «sin hogar»", async () => {
        const env = await setup({ url: "/reportes-hogar" });
        TestBed.tick();
        must(env.http.match((r) => r.url === GROUPS_URL)[0]).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
        await settle(env.fixture);
        expect(byTestId(env, "households-error")).not.toBeNull();
        expect(text(env.el)).not.toContain("Todavía no tienes un hogar");
        must(
            [...must(byTestId(env, "households-error")).querySelectorAll("button")].find(
                (b) => text(b) === "Reintentar",
            ),
        ).click();
        await flushGroups(env);
        await answer(env, reportsTable());
        expect(env.el.querySelectorAll("zx-report-balance")).toHaveLength(1);
    });
});

describe("Balance del hogar (R2)", () => {
    it("netos en el orden del servidor, frases y «Tú», sin nada personal", async () => {
        const env = await openReports();
        const household = text(byTestId(env, "balance-household"));
        expect(household).toContain("Gastos del periodo $5,970.00");
        expect(household).toContain("Total que se debe entre miembros $123.00");
        expect(household).toContain("Deudas del hogar abiertas $50.00");
        expect(household).not.toContain("En disputa");
        const chart = must(must(byTestId(env, "balance-household")).querySelector("zx-diverging-bar-chart"));
        expect([...chart.querySelectorAll("tbody tr")].map((r) => text(r))).toEqual([
            "Tú +$123.00 Le deben",
            "Luis -$123.00 Debe",
        ]);
        expect(text(byTestId(env, "nets-note"))).toBe("Saldos vigentes de todo el hogar; no cambian con el periodo.");
        expect(byTestId(env, "balance-personal")).toBeNull();
        for (const hidden of ["Tus cuentas", "Patrimonio neto", "Nómina", "Tuyo", "Del hogar"]) {
            expect(text(env.el)).not.toContain(hidden);
        }
    });
    it("«En disputa» solo con valor y «Todos están a mano» con todo en cero", async () => {
        const disputed = await openReports("/reportes-hogar", {
            balance: { body: { data: balanceReport({ household: { disputedDebtsInCents: 900 } }) } },
        });
        expect(text(byTestId(disputed, "balance-household"))).toContain("En disputa $9.00");
        resetBody();
        const even = await openReports("/reportes-hogar", {
            balance: {
                body: {
                    data: balanceReport({
                        household: {
                            members: [
                                { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa1b2", netInCents: 0 },
                                { userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbc3d4", netInCents: 0 },
                            ],
                        },
                    }),
                },
            },
        });
        expect(text(byTestId(even, "all-even"))).toBe("Todos están a mano.");
        expect(even.el.querySelector("zx-diverging-bar-chart")).toBeNull();
    });
});

describe("Distribución del hogar (R2)", () => {
    it("la dona y su tabla muestran los porcentajes del servidor, sin nada personal", async () => {
        const env = await openReports("/reportes-hogar?vista=distribucion");
        expect(params(must(must(env.seen["distribucion"])[0]))).toEqual({ grupo: GROUP_ID, mes: "2026-12" });
        const donut = must(env.el.querySelector("zx-donut-chart"));
        expect([...donut.querySelectorAll("tbody tr")].map((r) => text(r))).toEqual([
            "Alimentos $3,520.00 77.9 % 3",
            "Servicios $1,000.00 22.1 % 1",
        ]);
        expect(text(donut.querySelector("[data-testid='chart-description']"))).toBe(
            "Gráfica de dona. Alimentos 77.9 %, Servicios 22.1 %.",
        );
        expect(byTestId(env, "dist-personal")).toBeNull();
        expect(text(env.el)).not.toContain("Tus gastos");
    });

    it("por persona usa nombres y muestra 0 pagado", async () => {
        const env = await openReports("/reportes-hogar?vista=distribucion");
        const chart = must(env.el.querySelectorAll("zx-column-chart")[0]);
        expect([...chart.querySelectorAll("tbody tr")].map((r) => text(r))).toEqual([
            "Tú $4,520.00 $3,000.00",
            "Luis $0.00 $1,520.00",
        ]);
    });

    it("categoryName vacío o Unknown se muestra como «Sin nombre»", async () => {
        const base = distributionReport();
        const env = await openReports("/reportes-hogar?vista=distribucion", {
            distribucion: {
                body: {
                    data: distributionReport({
                        household: {
                            byCategory: [
                                { ...must(base.household.byCategory[0]), categoryName: "" },
                                { ...must(base.household.byCategory[1]), categoryName: "Unknown" },
                            ],
                        },
                    }),
                },
            },
        });
        const labels = [...must(env.el.querySelector("zx-donut-chart")).querySelectorAll("tbody th")].map((th) =>
            text(th),
        );
        expect(labels).toEqual(["Sin nombre", "Sin nombre"]);
    });

    it("más de seis categorías: «Otras» en la gráfica y la tabla completa", async () => {
        const byCategory = Array.from({ length: 8 }, (_, i) => ({
            categoryId: `c0000000-0000-4000-8000-00000000010${String(i)}`,
            categoryName: `Cat ${String(i)}`,
            count: 1,
            totalInCents: (8 - i) * 1000,
            percent: 12.5,
        }));
        const env = await openReports("/reportes-hogar?vista=distribucion", {
            distribucion: { body: { data: distributionReport({ household: { byCategory } }) } },
        });
        const donut = must(env.el.querySelector("zx-donut-chart"));
        expect(donut.querySelectorAll("[data-testid='chart-slice']")).toHaveLength(6);
        expect(donut.querySelectorAll("tbody tr")).toHaveLength(8);
        expect(text(donut.querySelector("[data-testid='chart-description']"))).toContain("Otras");
    });

    it("sin gastos del hogar muestra el vacío", async () => {
        const env = await openReports("/reportes-hogar?vista=distribucion", {
            distribucion: {
                body: {
                    data: distributionReport({
                        household: { expenseCount: 0, totalInCents: 0, byCategory: [], byPerson: [] },
                    }),
                },
            },
        });
        expect(text(byTestId(env, "dist-household"))).toContain("No hay gastos del hogar en este periodo.");
    });
});

describe("Analítica (R12)", () => {
    it("pide con grupo y periodo y muestra la serie con «parcial» en el mes en curso", async () => {
        const env = await openReports("/reportes-hogar?vista=analitica&periodo=6m");
        const chart = must(env.el.querySelector("zx-column-chart"));
        const rows = [...chart.querySelectorAll("tbody tr")].map((r) => text(r));
        expect(rows).toHaveLength(6);
        expect(rows[0]).toBe("jul $0.00 — Completo");
        expect(rows[2]).toBe("sep $1,200.00 +20 % Completo");
        expect(rows[3]).toContain("−25 %");
        expect(rows[5]).toBe("dic $5,970.00 — parcial");
    });

    it("resumen con raya para null y filas de mes más alto y bajo ocultas con total 0", async () => {
        const report = analyticsReport();
        const env = await openReports("/reportes-hogar?vista=analitica&periodo=6m", {
            analitica: {
                body: {
                    data: analyticsReport({
                        summary: {
                            ...report.summary,
                            averageMonthlyInCents: null,
                            medianMonthlyInCents: null,
                            highestMonth: { month: "2026-07", totalInCents: 0 },
                            lowestMonth: { month: "2026-07", totalInCents: 0 },
                        },
                    }),
                },
            },
        });
        const summary = text(byTestId(env, "analytics-summary"));
        expect(summary).toContain("Promedio mensual —");
        expect(summary).toContain("Mediana mensual —");
        expect(summary).not.toContain("Mes más alto");
        expect(summary).not.toContain("Mes más bajo");
        resetBody();
        const shown = await openReports("/reportes-hogar?vista=analitica&periodo=6m");
        const text2 = text(byTestId(shown, "analytics-summary"));
        expect(text2).toContain("Mes más alto $1,200.00 septiembre de 2026");
        expect(text2).toContain("Mes más bajo $1,000.00 agosto de 2026");
    });

    it.each([
        ["up", "Al alza", "trending_up"],
        ["down", "A la baja", "trending_down"],
        ["flat", "Estable", "trending_flat"],
        ["insufficient_data", "Datos insuficientes: se requieren 3 meses completos", "hourglass_empty"],
    ] as const)("la tendencia %s dice «%s» con su icono", async (direction, label, icon) => {
        const base = analyticsReport();
        const env = await openReports("/reportes-hogar?vista=analitica&periodo=6m", {
            analitica: {
                body: {
                    data: analyticsReport({
                        trend: {
                            ...base.trend,
                            direction,
                            slopeInCentsPerMonth: direction === "insufficient_data" ? null : 15_000,
                        },
                    }),
                },
            },
        });
        const trend = must(byTestId(env, "analytics-trend"));
        expect(text(byTestId(env, "trend-label"))).toBe(label);
        expect(trend.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe(icon);
        expect(byTestId(env, "trend-slope") !== null).toBe(direction !== "insufficient_data");
        if (direction !== "insufficient_data") {
            expect(text(byTestId(env, "trend-slope"))).toBe("+$150.00 al mes");
        }
    });

    it("con un solo mes sugiere elegir últimos 6 meses", async () => {
        const base = analyticsReport();
        const env = await openReports("/reportes-hogar?vista=analitica", {
            analitica: {
                body: {
                    data: analyticsReport({
                        series: [must(base.series[5])],
                        trend: {
                            ...base.trend,
                            direction: "insufficient_data",
                            slopeInCentsPerMonth: null,
                            slopePercentOfMean: null,
                        },
                    }),
                },
            },
        });
        expect(text(byTestId(env, "trend-suggest"))).toBe("Elige últimos 6 meses para ver la tendencia.");
        expect(env.el.querySelectorAll("zx-column-chart tbody tr")).toHaveLength(1);
        expect(env.el.querySelector("zx-column-chart svg")).not.toBeNull();
    });

    it("miembros con nombres y deudas simplificadas con deudor y acreedor", async () => {
        const env = await openReports("/reportes-hogar?vista=analitica&periodo=6m");
        const members = must(
            [...env.el.querySelectorAll("zx-report-table")]
                .map((t) => text(t))
                .find((t) => t.startsWith("Por miembro")),
        );
        expect(members).toContain("Tú $4,520.00 $3,000.00 +$1,520.00 75.7 % 50.3 %");
        expect(members).toContain("Luis");
        expect(members).toContain("—");
        expect([...must(byTestId(env, "debt-edges")).querySelectorAll("li")].map((li) => text(li))).toEqual([
            "Luis le debe a Tú $123.00",
        ]);
        expect(text(byTestId(env, "debts-total"))).toBe("1 pago por $123.00 en total");
    });

    it("sin deudas y con settled verdadero dice «Todo está saldado.»", async () => {
        const base = analyticsReport();
        const env = await openReports("/reportes-hogar?vista=analitica&periodo=6m", {
            analitica: {
                body: {
                    data: analyticsReport({
                        debts: { ...base.debts, edges: [], settled: true, transferCount: 0, totalTransferInCents: 0 },
                    }),
                },
            },
        });
        expect(text(byTestId(env, "debts-settled"))).toBe("Todo está saldado.");
    });
});

describe("Exportación (R13)", () => {
    function stubDownload() {
        const create = vi.fn().mockReturnValue("blob:x");
        const revoke = vi.fn();
        Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
        const downloads: string[] = [];
        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
            this: HTMLAnchorElement,
        ) {
            downloads.push(this.download);
        });
        return {
            create,
            revoke,
            downloads,
            restore: () => {
                click.mockRestore();
                Reflect.deleteProperty(URL, "createObjectURL");
                Reflect.deleteProperty(URL, "revokeObjectURL");
            },
        };
    }

    it("pide el formato con grupo y periodo explícito, descarga con el nombre del servidor y avisa", async () => {
        const download = stubDownload();
        try {
            const env = await openReports("/reportes-hogar?periodo=6m");
            must(byTestId(env, "export-csv")).click();
            await settle(env.fixture);
            expect(byTestId(env, "export-csv")?.getAttribute("aria-busy")).toBe("true");
            expect(text(byTestId(env, "export-csv"))).toBe("Preparando…");
            expect(text(byTestId(env, "export-pdf"))).toContain("PDF");
            const [request] = requestsTo(env, EXPORT_URL("csv"));
            expect(must(request).request.responseType).toBe("blob");
            expect(params(must(request))).toEqual({
                grupo: GROUP_ID,
                from: "2026-07-01T00:00:00-06:00",
                to: "2027-01-01T00:00:00-06:00",
            });
            must(request).flush(new Blob(["\uFEFFReporte ejecutivo del hogar"], { type: "text/csv; charset=utf-8" }), {
                headers: new HttpHeaders({
                    "Content-Disposition": 'attachment; filename="reporte-ejecutivo-20260701-20261231.csv"',
                }),
            });
            await settle(env.fixture);
            expect(download.downloads).toEqual(["reporte-ejecutivo-20260701-20261231.csv"]);
            await new Promise((resolve) => setTimeout(resolve, 5));
            expect(download.revoke).toHaveBeenCalledWith("blob:x");
            expect(toastMessages()).toContain("Informe descargado.");
            expect(text(byTestId(env, "export-csv"))).toContain("CSV");
        } finally {
            download.restore();
        }
    });

    it("un solo vuelo por formato y los demás siguen libres", async () => {
        const download = stubDownload();
        try {
            const env = await openReports();
            must(byTestId(env, "export-csv")).click();
            must(byTestId(env, "export-csv")).click();
            must(byTestId(env, "export-excel")).click();
            await settle(env.fixture);
            expect(requestsTo(env, EXPORT_URL("csv"))).toHaveLength(1);
            expect(requestsTo(env, EXPORT_URL("excel"))).toHaveLength(1);
            expect(byTestId(env, "export-pdf")?.getAttribute("aria-busy")).toBeNull();
        } finally {
            download.restore();
        }
    });

    it("muestra la nota de contenido y el periodo que se exportará", async () => {
        const env = await openReports();
        expect(text(byTestId(env, "export-note"))).toBe("Incluye solo datos del hogar, no tus cuentas personales.");
        expect(text(byTestId(env, "export-period"))).toBe("Se exportará: diciembre de 2026.");
    });

    it.each([
        [422, "unprocessable_entity", "Hay demasiados datos para este periodo. Elige un periodo más corto."],
        [504, "gateway_timeout", "El informe tardó demasiado. Inténtalo con un periodo más corto."],
        [503, "service_unavailable", "El servidor está ocupado."],
        [500, "internal_server_error", "No pudimos cargar esta información."],
    ])("un %i del archivo (cuerpo Blob JSON) muestra su texto con «Reintentar»", async (status, code, message) => {
        const download = stubDownload();
        try {
            const env = await openReports();
            must(byTestId(env, "export-pdf")).click();
            await settle(env.fixture);
            must(requestsTo(env, EXPORT_URL("pdf"))[0]).flush(
                new Blob([JSON.stringify({ error: { code, message: "x" } })], { type: "application/json" }),
                { status, statusText: "e" },
            );
            await settle(env.fixture);
            await new Promise((resolve) => setTimeout(resolve, 5));
            await settle(env.fixture);
            expect(text(byTestId(env, "export-error"))).toContain(message);
            expect(byTestId(env, "export-retry")).not.toBeNull();
            expect(download.downloads).toHaveLength(0);
        } finally {
            download.restore();
        }
    });

    it("un 403 descarta el hogar y un cuerpo de otro tipo se dice «No se pudo generar el archivo.»", async () => {
        const download = stubDownload();
        try {
            const env = await openReports();
            must(byTestId(env, "export-pdf")).click();
            await settle(env.fixture);
            must(requestsTo(env, EXPORT_URL("pdf"))[0]).flush(new Blob(["<html>"], { type: "text/html" }));
            await settle(env.fixture);
            expect(text(byTestId(env, "export-error"))).toBe("No se pudo generar el archivo.");
            must(byTestId(env, "export-retry")).click();
            await settle(env.fixture);
            must(requestsTo(env, EXPORT_URL("pdf"))[0]).flush(
                new Blob([JSON.stringify({ error: { code: "forbidden", message: "x" } })], {
                    type: "application/json",
                }),
                { status: 403, statusText: "e" },
            );
            await settle(env.fixture);
            await new Promise((resolve) => setTimeout(resolve, 5));
            await settle(env.fixture);
            expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
        } finally {
            download.restore();
        }
    });
});

describe("Privacidad (R15)", () => {
    it("ningún reporte guarda nada en el almacenamiento del navegador ni muestra correos", async () => {
        const setItem = vi.spyOn(Storage.prototype, "setItem");
        const env = await openReports("/reportes-hogar");
        expect(setItem).not.toHaveBeenCalled();
        expect(env.el.textContent).not.toMatch(/@[a-z]/i);
        setItem.mockRestore();
    });
});
