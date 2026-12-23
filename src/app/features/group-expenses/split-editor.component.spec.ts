import { TestBed } from "@angular/core/testing";
import { ANA_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { query, queryInput } from "@app/testing/dom";
import type { SplitState } from "./expense-split";
import { SplitEditorComponent, type EditorMember } from "./split-editor.component";

const MEMBERS: EditorMember[] = [
    { userId: ANA_ID, name: "Tú", avatarName: "Ana Gómez", mine: true },
    { userId: LUIS_ID, name: "Miembro ·c3d4", mine: false },
    { userId: REA_ID, name: "Miembro ·e5f6", mine: false },
];

function initial(patch: Partial<SplitState> = {}): SplitState {
    return { mode: "equal", marked: new Set([ANA_ID, LUIS_ID, REA_ID]), amounts: new Map(), ...patch };
}

async function setup(total: number | null = 10_000, members = MEMBERS, state = initial()) {
    const fixture = TestBed.createComponent(SplitEditorComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.componentRef.setInput("members", members);
    fixture.componentRef.setInput("total", total);
    fixture.componentRef.setInput("state", state);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const flush = async () => {
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };
    return {
        fixture,
        el,
        flush,
        state: () => fixture.componentInstance.state(),
        shares: () => [...el.querySelectorAll("[data-testid='share']")].map((s) => s.textContent.trim()),
        radio: (label: string) =>
            [...el.querySelectorAll("[role='radio']")].find((r) => r.textContent.trim() === label) as HTMLElement,
        checkbox: (label: string) => {
            const found = [...el.querySelectorAll<HTMLInputElement>("input[type='checkbox']")].find(
                (input) =>
                    el.querySelector(`#${input.getAttribute("aria-labelledby") ?? "-"}`)?.textContent.trim() === label,
            );
            if (!found) {
                throw new Error(`Sin casilla para ${label}`);
            }
            return found;
        },
        money: (name: string) => {
            const found = [...el.querySelectorAll("label")].find((l) => l.textContent.trim() === `Monto de ${name}`);
            return queryInput(el, `#${found?.htmlFor ?? ""}`);
        },
        async write(name: string, value: string) {
            const input = this.money(name);
            input.value = value;
            input.dispatchEvent(new Event("input"));
            await flush();
        },
        async custom() {
            this.radio("Personalizada").click();
            await flush();
        },
    };
}

afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
});

const alert = (el: HTMLElement) => el.querySelector("[role='alert'][data-testid='split-error']");

describe("SplitEditorComponent", () => {
    it("partes iguales con todos marcados: $100.00 entre tres reparte [$33.34, $33.33, $33.33] en el orden de la lista", async () => {
        const v = await setup();
        expect(v.shares()).toEqual(["$33.34", "$33.33", "$33.33"]);
        expect(v.el.querySelector("[data-testid='split-exact']")?.textContent).toContain("División exacta");
        expect(v.el.querySelector("[data-testid='split-exact']")?.textContent).toContain("$100.00");
        expect(v.el.querySelector("[data-testid='cents-note']")?.textContent).toContain(
            "Los centavos que sobran se asignan a los primeros de la lista.",
        );
        expect(alert(v.el)).toBeNull();
    });

    it("el control segmentado es un radiogroup «Tipo de división» con «Partes iguales» marcado", async () => {
        const v = await setup();
        expect(query(v.el, "[role='radiogroup']").getAttribute("aria-label")).toBe("Tipo de división");
        expect(v.radio("Partes iguales").getAttribute("aria-checked")).toBe("true");
        expect(v.radio("Personalizada").getAttribute("aria-checked")).toBe("false");
    });

    it("desmarcar a una persona recalcula y su parte se muestra «—»", async () => {
        const v = await setup();
        v.checkbox("Miembro ·e5f6").click();
        await v.flush();
        expect(v.shares()).toEqual(["$50.00", "$50.00"]);
        expect(v.el.querySelector("[data-testid='cents-note']")).toBeNull();
        expect(v.el.textContent).toContain("—");
        expect([...v.state().marked]).toEqual([ANA_ID, LUIS_ID]);
    });

    it("con el monto vacío o inválido las partes muestran «—» y se pide el total", async () => {
        const v = await setup(null);
        expect(v.shares()).toEqual(["—", "—", "—"]);
        expect(v.el.querySelector("[data-testid='split-hint']")?.textContent).toContain(
            "Escribe el monto total para ver cómo se divide.",
        );
        expect(v.el.querySelector("[data-testid='split-exact']")).toBeNull();
    });

    it("un monto menor que las personas bloquea con la frase mínima y ya no hay nota de $0.00", async () => {
        const v = await setup(1, MEMBERS.slice(0, 2), initial({ marked: new Set([ANA_ID, LUIS_ID]) }));
        expect(v.shares()).toEqual(["$0.01", "$0.00"]);
        expect(v.el.querySelector("[data-testid='zero-note']")).toBeNull();
        expect(v.el.textContent).not.toContain("Algunas partes son de");
        const blocking = query(v.el, "[data-testid='split-blocking']");
        expect(blocking.textContent).toContain("Cada persona debe recibir al menos $0.01.");
        expect(blocking.getAttribute("role")).toBe("alert");
    });

    it("el bloqueo de $0 desaparece al subir el monto o quitar a una persona", async () => {
        const v = await setup(2, MEMBERS, initial());
        expect(v.el.querySelector("[data-testid='split-blocking']")?.textContent).toContain("al menos $0.01");
        v.fixture.componentRef.setInput("total", 3);
        await v.flush();
        expect(v.el.querySelector("[data-testid='split-blocking']")).toBeNull();
        v.fixture.componentRef.setInput("total", 2);
        await v.flush();
        v.checkbox("Miembro ·e5f6").click();
        await v.flush();
        expect(v.el.querySelector("[data-testid='split-blocking']")).toBeNull();
    });

    it("el bloqueo de $0 no aparece sin monto y el foco de focusProblem va a ese bloque", async () => {
        const none = await setup(null);
        expect(none.el.querySelector("[data-testid='split-blocking']")).toBeNull();
        const v = await setup(2);
        v.fixture.componentInstance.focusProblem();
        expect(document.activeElement).toBe(query(v.el, "[data-testid='split-blocking']"));
    });

    it("sin nadie marcado muestra el mensaje y con más de 200 el tope", async () => {
        const v = await setup(10_000, MEMBERS, initial({ marked: new Set() }));
        expect(query(v.el, "[data-testid='split-blocking']").textContent).toContain(
            "Elige al menos una persona para dividir el gasto.",
        );
        const many = Array.from({ length: 201 }, (_, i) => ({
            userId: `u${String(i)}`,
            name: `Persona ${String(i)}`,
            mine: false,
        }));
        const big = await setup(10_000, many, initial({ marked: new Set(many.map((m) => m.userId)) }));
        expect(query(big.el, "[data-testid='split-blocking']").textContent).toContain(
            "Un gasto admite hasta 200 personas.",
        );
    });

    it("pasar a «Personalizada» precarga los montos con el reparto igual", async () => {
        const v = await setup();
        await v.custom();
        expect(v.money("Tú").value).toBe("33.34");
        expect(v.money("Miembro ·c3d4").value).toBe("33.33");
        expect(v.money("Miembro ·e5f6").value).toBe("33.33");
        expect(v.shares()).toEqual([]);
        expect(v.el.querySelector("[data-testid='split-exact']")?.textContent).toContain("División exacta");
    });

    it("escribir 33.35 muestra de inmediato la suma $100.01, «Sobran $0.01» y el alerta", async () => {
        const v = await setup();
        await v.custom();
        await v.write("Tú", "33.35");
        const block = alert(v.el);
        expect(block).not.toBeNull();
        expect(block?.textContent).toContain("La división debe sumar $100.00");
        expect(block?.textContent).toContain("Suma actual: $100.01");
        expect(block?.textContent).toContain("Sobran $0.01");
        expect(v.el.querySelector("[data-testid='split-exact']")).toBeNull();
    });

    it("«Faltan» cuando la suma es menor y al ajustar a la suma exacta el alerta desaparece", async () => {
        const v = await setup();
        await v.custom();
        await v.write("Tú", "33.00");
        expect(alert(v.el)?.textContent).toContain("Faltan $0.34");
        await v.write("Tú", "33.34");
        expect(alert(v.el)).toBeNull();
        expect(v.el.querySelector("[data-testid='split-exact']")?.textContent).toContain("División exacta");
    });

    it("cambiar el total en personalizada conserva los montos y actualiza el error", async () => {
        const v = await setup();
        await v.custom();
        v.fixture.componentRef.setInput("total", 20_000);
        await v.flush();
        expect(v.money("Tú").value).toBe("33.34");
        expect(alert(v.el)?.textContent).toContain("La división debe sumar $200.00");
        expect(alert(v.el)?.textContent).toContain("Faltan $100.00");
    });

    it("ida y vuelta: volver a iguales descarta los montos y otra vez a personalizada los precarga", async () => {
        const v = await setup();
        await v.custom();
        await v.write("Tú", "10.00");
        v.radio("Partes iguales").click();
        await v.flush();
        expect(v.state().amounts.size).toBe(0);
        expect(v.shares()).toEqual(["$33.34", "$33.33", "$33.33"]);
        await v.custom();
        expect(v.money("Tú").value).toBe("33.34");
    });

    it("desmarcar en personalizada quita su campo y su monto de la suma", async () => {
        const v = await setup();
        await v.custom();
        v.checkbox("Miembro ·e5f6").click();
        await v.flush();
        expect(v.el.querySelectorAll("zx-money-field")).toHaveLength(2);
        expect(v.state().amounts.has(REA_ID)).toBe(false);
        expect(alert(v.el)?.textContent).toContain("Suma actual: $66.67");
        expect(alert(v.el)?.textContent).toContain("Faltan $33.33");
    });

    it.each(["", "0", "abc", "0.00"])("el monto %j de un marcado se pide tras intentar enviar", async (value) => {
        const v = await setup();
        await v.custom();
        await v.write("Miembro ·c3d4", value);
        v.fixture.componentRef.setInput("submitted", true);
        await v.flush();
        expect(v.el.textContent).toContain("Escribe lo que corresponde a Miembro ·c3d4.");
        v.fixture.componentInstance.focusProblem();
        expect(document.activeElement).toBe(v.money("Miembro ·c3d4"));
    });

    it("el foco va al alerta de la suma cuando el envío se bloquea", async () => {
        const v = await setup();
        await v.custom();
        await v.write("Tú", "40.00");
        v.fixture.componentInstance.focusProblem();
        expect(document.activeElement).toBe(alert(v.el));
    });

    it("un error del servidor sobre participantes se muestra en el editor", async () => {
        const v = await setup();
        v.fixture.componentRef.setInput("serverIssue", "Cada persona puede aparecer una sola vez.");
        await v.flush();
        expect(query(v.el, "[data-testid='split-blocking']").textContent).toContain(
            "Cada persona puede aparecer una sola vez.",
        );
    });

    it("un aviso del servidor por fila se pinta bajo esa fila, marca su casilla y recibe el foco", async () => {
        const v = await setup();
        v.fixture.componentRef.setInput(
            "serverRowIssues",
            new Map([[LUIS_ID, "Miembro ·c3d4 ya no pertenece al hogar."]]),
        );
        await v.flush();
        const issue = query(v.el, "[data-testid='split-row-issue']");
        expect(issue.textContent).toContain("Miembro ·c3d4 ya no pertenece al hogar.");
        expect(issue.getAttribute("role")).toBe("alert");
        expect(issue.classList.contains("zx-content-in")).toBe(true);
        const row = v.checkbox("Miembro ·c3d4").closest("li");
        expect(row?.contains(issue)).toBe(true);
        expect(v.checkbox("Miembro ·c3d4").getAttribute("aria-invalid")).toBe("true");
        expect(v.checkbox("Miembro ·c3d4").getAttribute("aria-describedby")).toBe(issue.id);
        expect(v.checkbox("Tú").hasAttribute("aria-invalid")).toBe(false);
        expect(v.el.querySelectorAll("[data-testid='split-row-issue']")).toHaveLength(1);
        v.fixture.componentInstance.focusProblem();
        expect(document.activeElement).toBe(v.checkbox("Miembro ·c3d4"));
    });

    it("en personalizada el foco del aviso por fila va al campo de monto de esa persona", async () => {
        const v = await setup();
        await v.custom();
        v.fixture.componentRef.setInput(
            "serverRowIssues",
            new Map([[REA_ID, "Miembro ·e5f6 ya no pertenece al hogar."]]),
        );
        await v.flush();
        v.fixture.componentInstance.focusProblem();
        expect(document.activeElement).toBe(v.money("Miembro ·e5f6"));
        expect(query(v.el, "[data-testid='split-row-issue']").textContent).toContain("ya no pertenece al hogar");
    });

    it("el aviso por fila gana al foco de un monto faltante", async () => {
        const v = await setup();
        await v.custom();
        await v.write("Tú", "");
        v.fixture.componentRef.setInput("submitted", true);
        v.fixture.componentRef.setInput(
            "serverRowIssues",
            new Map([[REA_ID, "Miembro ·e5f6 ya no pertenece al hogar."]]),
        );
        await v.flush();
        v.fixture.componentInstance.focusProblem();
        expect(document.activeElement).toBe(v.money("Miembro ·e5f6"));
    });

    it("las filas son una lista con casillas nativas etiquetadas por el nombre y un avatar con iniciales por persona", async () => {
        const v = await setup();
        expect(v.el.querySelectorAll("ul > li[data-testid='split-row']")).toHaveLength(3);
        expect(v.checkbox("Tú").checked).toBe(true);
        const avatars = [...v.el.querySelectorAll("zx-avatar")].map((avatar) => avatar.textContent.trim());
        expect(avatars).toEqual(["AG", "C3", "E5"]);
        expect(v.el.querySelectorAll("li zx-avatar.bg-primary-container")).toHaveLength(1);
    });

    it("calca el mockup: la línea de división, el control en píldora y la lista con borde y divisores", async () => {
        const v = await setup();
        expect(v.el.querySelector("span.font-label.text-label-lg")?.textContent.trim()).toBe("División");
        const group = query(v.el, "[role='radiogroup']");
        expect(group.className).toContain("rounded-full");
        expect(group.className).toContain("grid-cols-2");
        expect(v.radio("Partes iguales").className).toContain("shadow-sm");
        expect(v.radio("Personalizada").className).not.toContain("shadow-sm");
        const list = query(v.el, "ul");
        expect(list.className).toContain("divide-y");
        expect(list.className).toContain("rounded-md");
        const row = v.checkbox("Tú").closest("label");
        expect(row?.className).toContain("min-h-12");
        expect(row?.className).toContain("sm:min-h-0");
        expect(row?.className).toContain("pl-gutter-md");
        expect(v.radio("Personalizada").className).toContain("sm:min-h-8");
        expect(v.checkbox("Tú").className).toContain("h-5");
        expect(v.checkbox("Tú").className).toContain("sm:h-4");
    });

    it("las flechas mueven el modo entre «Partes iguales» y «Personalizada» y llevan el foco", async () => {
        const v = await setup();
        v.radio("Partes iguales").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        await v.flush();
        expect(v.radio("Personalizada").getAttribute("aria-checked")).toBe("true");
        expect(document.activeElement).toBe(v.radio("Personalizada"));
        expect(v.radio("Personalizada").tabIndex).toBe(0);
        expect(v.radio("Partes iguales").tabIndex).toBe(-1);
    });

    it("un nombre largo se corta por palabra para no desbordar la fila", async () => {
        const long = [{ userId: ANA_ID, name: "x".repeat(200), mine: false }];
        const v = await setup(10_000, long, initial({ marked: new Set([ANA_ID]) }));
        const name = query(v.el, "li span.min-w-0");
        expect(name.className).toContain("[overflow-wrap:anywhere]");
        expect(name.textContent).toHaveLength(200);
    });

    it("las filas entran escalonadas y las cifras usan zxValueFlash", async () => {
        const v = await setup();
        const rows = [...v.el.querySelectorAll("li[data-testid='split-row']")] as HTMLElement[];
        expect(rows.every((row) => row.classList.contains("zx-item-in"))).toBe(true);
        expect(rows.map((row) => row.style.getPropertyValue("--zx-index"))).toEqual(["0", "1", "2"]);
        v.fixture.componentRef.setInput("total", 20_000);
        await v.flush();
        expect(v.el.querySelector("[data-testid='share'].zx-value-flash")).not.toBeNull();
    });
});
