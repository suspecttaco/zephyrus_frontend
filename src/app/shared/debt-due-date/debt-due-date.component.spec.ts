import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { NOW, TIME_ZONE } from "../format/clock";
import { DebtDueDateComponent } from "./debt-due-date.component";
import { isOverdue } from "./overdue";

const TODAY = "2026-12-15";

interface Options {
    dueDate?: string | null;
    open?: boolean;
    editable?: boolean;
    now?: string;
    timeZone?: string;
}

async function setup({
    dueDate = null,
    open = true,
    editable = true,
    now = "2026-12-15T18:00:00Z",
    timeZone = "America/Mexico_City",
}: Options = {}) {
    TestBed.configureTestingModule({
        providers: [
            { provide: NOW, useValue: () => new Date(now) },
            { provide: TIME_ZONE, useValue: timeZone },
        ],
    });
    const fixture = TestBed.createComponent(DebtDueDateComponent);
    fixture.componentRef.setInput("dueDate", dueDate);
    fixture.componentRef.setInput("open", open);
    fixture.componentRef.setInput("editable", editable);
    const saved: (string | null)[] = [];
    fixture.componentInstance.save.subscribe((value) => saved.push(value));
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement, saved };
}

type Env = Awaited<ReturnType<typeof setup>>;

const byId = (env: Env, id: string) => env.el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const textOf = (env: Env, id: string) => byId(env, id)?.textContent.trim().replace(/\s+/g, " ") ?? null;
const input = (env: Env) => env.el.querySelector<HTMLInputElement>("input[type='date']");
const field = (env: Env) => query(env.el, "input[type='date']") as HTMLInputElement;

async function openPanel(env: Env) {
    byId(env, "due-date-edit")?.click();
    await env.fixture.whenStable();
}

async function type(env: Env, value: string) {
    const target = field(env);
    target.value = value;
    target.dispatchEvent(new Event("input"));
    await env.fixture.whenStable();
}

async function submit(env: Env) {
    byId(env, "due-date-save")?.click();
    await env.fixture.whenStable();
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("isOverdue (F68 R18)", () => {
    it.each([
        ["ayer", "2026-12-14", true, true],
        ["hoy", TODAY, true, false],
        ["mañana", "2026-12-16", true, false],
        ["sin fecha", null, true, false],
        ["cerrada con fecha pasada", "2026-12-14", false, false],
    ] as const)("%s", (_name, date, open, expected) => {
        expect(isOverdue(date, open, TODAY)).toBe(expected);
    });
});

describe("DebtDueDateComponent: línea (F68 R17, R18)", () => {
    it.each([
        ["abierta a futuro", { dueDate: "2026-12-20" }, "Vence el 20 dic 2026", false],
        ["abierta hoy", { dueDate: TODAY }, "Vence el 15 dic 2026", false],
        ["vencida", { dueDate: "2026-12-14" }, "Venció el 14 dic 2026", true],
        ["abierta sin fecha", {}, "Sin fecha de vencimiento", false],
        ["cerrada con fecha", { dueDate: "2026-12-14", open: false }, "Vencimiento: 14 dic 2026", false],
    ] as const)("%s", async (_name, options, line, overdue) => {
        const env = await setup(options);
        expect(textOf(env, "due-date")).toBe(line);
        expect(byId(env, "overdue-badge") !== null).toBe(overdue);
        expect(textOf(env, "overdue-badge")).toBe(overdue ? "event_busyVencida" : null);
    });

    it("cerrada y sin fecha no muestra nada", async () => {
        const env = await setup({ open: false });
        expect(env.el.textContent.trim()).toBe("");
    });

    it.each([
        ["America/Mexico_City", false],
        ["Europe/Madrid", true],
    ])("el día de hoy sale de la zona %s", async (timeZone, overdue) => {
        const env = await setup({ dueDate: TODAY, now: "2026-12-16T02:00:00Z", timeZone });
        expect(byId(env, "overdue-badge") !== null).toBe(overdue);
    });
});

describe("DebtDueDateComponent: edición (F68 R20-R22)", () => {
    it.each([
        ["sin permiso", { editable: false }],
        ["cerrada", { open: false, dueDate: "2026-12-20" }],
    ])("%s no ofrece el botón", async (_name, options) => {
        const env = await setup(options);
        expect(byId(env, "due-date-edit")).toBeNull();
    });

    it("«Poner fecha» abre el panel con el mínimo hoy, enfoca el campo y no ofrece quitar", async () => {
        const env = await setup();
        expect(textOf(env, "due-date-edit")).toContain("Poner fecha");
        await openPanel(env);
        expect(byId(env, "due-date-edit")?.getAttribute("aria-expanded")).toBe("true");
        expect(env.el.textContent).toContain("Fecha de vencimiento");
        expect(input(env)?.min).toBe(TODAY);
        expect(document.activeElement).toBe(input(env));
        expect(byId(env, "due-date-remove")).toBeNull();
        expect(byId(env, "due-date-save")?.getAttribute("aria-disabled")).toBe("true");
        await type(env, "2026-12-20");
        expect(byId(env, "due-date-save")?.getAttribute("aria-disabled")).toBeNull();
        await submit(env);
        expect(env.saved).toEqual(["2026-12-20"]);
    });

    it("con fecha arranca en ella, guardar sin cambio está deshabilitado y «Quitar fecha» pide quitarla", async () => {
        const env = await setup({ dueDate: "2026-12-20" });
        expect(textOf(env, "due-date-edit")).toContain("Cambiar fecha");
        await openPanel(env);
        expect(input(env)?.value).toBe("2026-12-20");
        await submit(env);
        expect(env.saved).toEqual([]);
        byId(env, "due-date-remove")?.click();
        expect(env.saved).toEqual([null]);
    });

    it("vencida arranca con el campo vacío y una fecha pasada no se envía", async () => {
        const env = await setup({ dueDate: "2026-12-01" });
        await openPanel(env);
        expect(input(env)?.value).toBe("");
        await type(env, "2026-12-10");
        await submit(env);
        expect(env.saved).toEqual([]);
        expect(env.el.textContent).toContain("La fecha debe ser hoy o posterior.");
        await type(env, TODAY);
        expect(env.el.textContent).not.toContain("La fecha debe ser hoy o posterior.");
    });

    it("muestra el rechazo del servidor en el campo hasta que se cambia la fecha", async () => {
        const env = await setup();
        await openPanel(env);
        await type(env, "2026-12-20");
        env.fixture.componentRef.setInput("error", "La fecha debe ser hoy o posterior.");
        await env.fixture.whenStable();
        expect(env.el.textContent).toContain("La fecha debe ser hoy o posterior.");
        expect(input(env)?.value).toBe("2026-12-20");
        await type(env, "2026-12-21");
        expect(env.el.textContent).not.toContain("La fecha debe ser hoy o posterior.");
    });

    it("mientras guarda no vuelve a enviar", async () => {
        const env = await setup({ dueDate: "2026-12-20" });
        await openPanel(env);
        await type(env, "2026-12-25");
        env.fixture.componentRef.setInput("busy", true);
        await env.fixture.whenStable();
        await submit(env);
        byId(env, "due-date-remove")?.click();
        expect(env.saved).toEqual([]);
        expect(byId(env, "due-date-save")?.getAttribute("aria-busy")).toBe("true");
    });

    it("«Volver» y un cambio de la fecha cierran el panel y devuelven el foco al botón", async () => {
        const env = await setup({ dueDate: "2026-12-20" });
        await openPanel(env);
        const back = [...env.el.querySelectorAll("button")].find((item) => item.textContent.trim() === "Volver");
        back?.click();
        await env.fixture.whenStable();
        expect(byId(env, "due-date-edit")?.getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(byId(env, "due-date-edit"));
        await openPanel(env);
        env.fixture.componentRef.setInput("dueDate", "2026-12-31");
        await env.fixture.whenStable();
        expect(byId(env, "due-date-edit")?.getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(byId(env, "due-date-edit"));
    });
});
