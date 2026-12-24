import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService, type SessionUser } from "@app/core/auth";
import {
    BROWSER_TIME_ZONE,
    PREFERENCES_STORAGE,
    PreferenceCatalogs,
    PreferencesService,
    type CatalogState,
    type PreferencesStatus,
    type SaveResult,
} from "@app/core/preferences";
import { NOW } from "@app/shared";
import { query } from "@app/testing/dom";
import { TimeZoneProposalComponent } from "./time-zone-proposal.component";

const CATALOG: CatalogState = {
    status: "ready",
    items: [
        { value: "America/Mazatlan", label: "Mazatlan" },
        { value: "America/Mexico_City", label: "Mexico City" },
    ],
};

class FakeStorage {
    readonly data = new Map<string, string>();
    getItem(key: string) {
        return this.data.get(key) ?? null;
    }
    setItem(key: string, value: string) {
        this.data.set(key, value);
    }
    removeItem(key: string) {
        this.data.delete(key);
    }
}

function setup(options: { save?: SaveResult; browser?: string; catalog?: CatalogState } = {}) {
    const confirmed = signal({ timeZone: "America/Mexico_City" });
    const status = signal<PreferencesStatus>("ready");
    const ensure = vi.fn();
    const saveFormat = vi.fn((change: { timeZone?: string | null }): Promise<SaveResult> => {
        const result = options.save ?? { ok: true };
        if (result.ok && typeof change.timeZone === "string") {
            confirmed.set({ timeZone: change.timeZone });
        }
        return Promise.resolve(result);
    });
    const storage = new FakeStorage();
    TestBed.configureTestingModule({
        providers: [
            { provide: AuthService, useValue: { user: signal({ id: "u1" } as SessionUser) } },
            { provide: PreferencesService, useValue: { status, confirmed, saveFormat } },
            { provide: PreferenceCatalogs, useValue: { timeZones: signal(options.catalog ?? CATALOG), ensure } },
            { provide: BROWSER_TIME_ZONE, useValue: options.browser ?? "America/Mazatlan" },
            { provide: PREFERENCES_STORAGE, useValue: storage },
            { provide: NOW, useValue: () => new Date("2026-12-18T06:30:00Z") },
        ],
    });
    const fixture = TestBed.createComponent(TimeZoneProposalComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, saveFormat, storage, ensure };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("TimeZoneProposalComponent", () => {
    it("muestra la propuesta con la ciudad y el desfase, como región etiquetada y con entrada animada", () => {
        const { el, ensure } = setup();
        const region = query(el, "section[role='region']");
        expect(region.getAttribute("aria-label")).toBe("Zona horaria");
        expect(query(el, "[data-testid='zone-proposal-text']").textContent.trim()).toBe(
            "Tu dispositivo está en Mazatlan (UTC\u221207:00). ¿Usar esta zona para tus cortes, pagos y reportes?",
        );
        expect(el.querySelector(".zx-pane-in-forward")).not.toBeNull();
        expect(ensure).toHaveBeenCalledWith(["timeZones"]);
        const buttons = [...el.querySelectorAll("button")];
        expect(buttons.map((button) => button.textContent.trim())).toEqual(["Ahora no", "Usar esta zona"]);
        expect(buttons.every((button) => button.className.includes("min-h-11"))).toBe(true);
        expect(el.contains(document.activeElement)).toBe(false);
    });

    it("no aparece si el navegador está fuera del catálogo", () => {
        expect(setup({ browser: "Etc/GMT+7" }).el.querySelector("section")).toBeNull();
    });

    it("no aparece mientras el catálogo no está listo, pero lo pide", () => {
        const { el, ensure } = setup({ catalog: { status: "loading", items: [] } });
        expect(el.querySelector("section")).toBeNull();
        expect(ensure).toHaveBeenCalledWith(["timeZones"]);
    });

    it("«Usar esta zona» guarda { timeZone } y cierra el aviso", async () => {
        const { el, fixture, saveFormat } = setup();
        [...el.querySelectorAll("button")].find((button) => button.textContent.includes("Usar esta zona"))?.click();
        await fixture.whenStable();
        fixture.detectChanges();
        expect(saveFormat).toHaveBeenCalledWith({ timeZone: "America/Mazatlan" });
        expect(el.querySelector("section")).toBeNull();
    });

    it("un error al guardar deja el aviso con «Intenta de nuevo»", async () => {
        const { el, fixture } = setup({ save: { ok: false, error: new Error("x") } });
        [...el.querySelectorAll("button")].find((button) => button.textContent.includes("Usar esta zona"))?.click();
        await fixture.whenStable();
        fixture.detectChanges();
        expect(query(el, "[data-testid='zone-proposal-error']").textContent.trim()).toBe(
            "No pudimos guardar la zona. Intenta de nuevo.",
        );
        expect(el.querySelector("section")).not.toBeNull();
    });

    it("«Ahora no» escribe zx.tz-prompt y cierra el aviso", () => {
        const { el, fixture, storage } = setup();
        const later = [...el.querySelectorAll("button")].find((button) => button.textContent.includes("Ahora no"));
        later?.click();
        fixture.detectChanges();
        expect(JSON.parse(storage.data.get("zx.tz-prompt") ?? "")).toEqual({
            userId: "u1",
            zones: ["America/Mazatlan"],
        });
        expect(el.querySelector("section")).toBeNull();
    });
});
