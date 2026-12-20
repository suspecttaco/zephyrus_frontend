import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, HOUSEHOLD_STORAGE } from "@app/core/groups";
import { ANA_ID, group, groupPage, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { query } from "@app/testing/dom";
import { HouseholdSwitcherComponent } from "./household-switcher.component";

const FAMILIA = group({ name: "Familia Gómez" });
const CASA = group({ id: OTHER_GROUP_ID, name: "Casa de playa" });

function fakeStorage() {
    const data = new Map<string, string>();
    return {
        data,
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => void data.set(key, value),
        removeItem: (key: string) => void data.delete(key),
    } as unknown as Storage & { data: Map<string, string> };
}

function setup() {
    const storage = fakeStorage();
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: {
                    user: signal({ id: ANA_ID, name: "Ana", email: "a@b.c", role: "MEMBER", createdAt: "x" }),
                    role: signal("MEMBER"),
                },
            },
            { provide: HOUSEHOLD_STORAGE, useValue: storage },
        ],
    });
    const fixture = TestBed.createComponent(HouseholdSwitcherComponent);
    fixture.detectChanges();
    TestBed.tick();
    return {
        fixture,
        storage,
        active: TestBed.inject(ActiveGroup),
        http: TestBed.inject(HttpTestingController),
        el: fixture.nativeElement as HTMLElement,
    };
}

async function load(env: ReturnType<typeof setup>, groups = [FAMILIA, CASA]) {
    env.http.expectOne((r) => r.url === "/api/v1/grupohogares").flush(groupPage(groups));
    await Promise.resolve();
    await Promise.resolve();
    env.fixture.detectChanges();
}

describe("HouseholdSwitcherComponent", () => {
    it("mientras carga muestra un marcador con el tamaño del control y sin saltos", () => {
        const env = setup();
        env.fixture.detectChanges();
        const placeholder = query(env.el, "[role='status']");
        expect(placeholder.classList.contains("h-11")).toBe(true);
        expect(env.el.querySelector("select")).toBeNull();
        env.http.expectOne((r) => r.url === "/api/v1/grupohogares");
    });

    it("sin grupos no pinta ningún control", async () => {
        const env = setup();
        await load(env, []);
        expect(env.el.querySelector("select")).toBeNull();
        expect(env.el.querySelector("[role='status']")).toBeNull();
        expect(env.el.textContent.trim()).toBe("");
    });

    it("si la carga falla el hueco queda vacío", async () => {
        const env = setup();
        env.http
            .expectOne((r) => r.url === "/api/v1/grupohogares")
            .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "x" });
        await Promise.resolve();
        await Promise.resolve();
        env.fixture.detectChanges();
        expect(env.el.querySelector("select")).toBeNull();
        expect(env.el.textContent.trim()).toBe("");
    });

    it("lista los grupos por nombre con el activo seleccionado", async () => {
        const env = setup();
        await load(env);
        const select = query(env.el, "select") as HTMLSelectElement;
        expect([...select.options].map((option) => option.textContent.trim())).toEqual([
            "Casa de playa",
            "Familia Gómez",
        ]);
        expect(select.value).toBe(OTHER_GROUP_ID);
    });

    it("cambiar de hogar actualiza activeId y localStorage sin recargar", async () => {
        const env = setup();
        await load(env);
        const select = query(env.el, "select") as HTMLSelectElement;
        select.value = FAMILIA.id;
        select.dispatchEvent(new Event("change"));
        env.fixture.detectChanges();
        expect(env.active.activeId()).toBe(FAMILIA.id);
        expect(env.storage.data.get(`zx.household.${ANA_ID}`)).toBe(FAMILIA.id);
        expect((query(env.el, "select") as HTMLSelectElement).value).toBe(FAMILIA.id);
    });

    it("en la cabecera la etiqueta es solo para lectores de pantalla y el control es compacto (máx. 12 rem)", async () => {
        const env = setup();
        await load(env);
        const label = query(env.el, "label");
        expect(label.textContent.trim()).toBe("Hogar activo:");
        expect(label.classList.contains("sr-only")).toBe(true);
        expect(label.getAttribute("for")).toBe(query(env.el, "select").id);
        expect(query(env.el, "select").closest("div.max-w-\\[12rem\\]")).not.toBeNull();
    });

    it("en la hoja la etiqueta es visible y el control ocupa el ancho", async () => {
        const env = setup();
        env.fixture.componentRef.setInput("variant", "sheet");
        await load(env);
        const label = query(env.el, "label");
        expect(label.classList.contains("sr-only")).toBe(false);
        expect(query(env.el, "select").closest("div.max-w-\\[12rem\\]")).toBeNull();
    });

    it("dos selectores en pantalla no repiten el id del control", () => {
        const first = TestBed.createComponent(HouseholdSwitcherComponent);
        const second = TestBed.createComponent(HouseholdSwitcherComponent);
        expect(first.componentInstance["id" as keyof object]).not.toBe(second.componentInstance["id" as keyof object]);
    });

    it("el selector mide al menos 44 px y puede truncar nombres largos", async () => {
        const env = setup();
        await load(env);
        const select = query(env.el, "select");
        expect(select.classList.contains("min-h-11")).toBe(true);
        expect(select.classList.contains("truncate")).toBe(true);
    });

    it("el selector admite teclado: es un select nativo enfocable con anillo de foco", async () => {
        const env = setup();
        await load(env);
        const select = query(env.el, "select") as HTMLSelectElement;
        expect(select.tabIndex).toBeGreaterThanOrEqual(0);
        expect(select.className).toContain("focus-visible:ring-2");
    });
});
