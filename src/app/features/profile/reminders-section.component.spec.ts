import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type SessionUser } from "@app/core/auth";
import { PREFERENCES_STORAGE, PreferencesService } from "@app/core/preferences";
import { THEME_STORAGE } from "@app/core/theme";
import { ToastService } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { RemindersSectionComponent } from "./reminders-section.component";

const USER: SessionUser = {
    id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11",
    email: "ana@example.com",
    name: "Ana",
    role: "READER",
    createdAt: "2026-12-05T10:00:00.000Z",
    emailVerified: true,
};
const URL = `/api/v1/usuarios/${USER.id}/preferencias`;
const SERVER = {
    userId: USER.id,
    currency: "MXN",
    locale: "es-MX",
    theme: "LIGHT",
    palette: "BOSQUE",
    timeZone: "America/Mexico_City",
    reminderLeadDays: 5,
    cardCutOffReminders: true,
    cardPaymentReminders: false,
    installmentChargeReminders: true,
    recurringPaymentReminders: true,
    debtReminders: true,
    updatedAt: "2026-12-15T18:00:00.000Z",
};

class FakeStorage {
    getItem(): string | null {
        return null;
    }
    setItem(): void {
        return;
    }
    removeItem(): void {
        return;
    }
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const serverError = { error: { code: "internal_server_error", message: "x" } };

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { user: signal<SessionUser | null>(USER) } },
            { provide: PREFERENCES_STORAGE, useValue: new FakeStorage() },
            { provide: THEME_STORAGE, useValue: new FakeStorage() },
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(PreferencesService);
    const fixture = TestBed.createComponent(RemindersSectionComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { http, service, fixture, el, toasts: TestBed.inject(ToastService) };
}

type Env = ReturnType<typeof setup>;

async function settle(env: Env) {
    await tick();
    env.fixture.detectChanges();
}

async function load(env: Env, response: object = SERVER, status = 200) {
    const loading = env.service.load();
    env.fixture.detectChanges();
    env.http.expectOne(URL).flush(response, { status, statusText: "x" });
    await loading;
    await settle(env);
}

const switches = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>("button[role='switch']")];
const states = (el: HTMLElement) => switches(el).map((item) => item.getAttribute("aria-checked"));
const lead = (el: HTMLElement) => query(el, "select") as HTMLSelectElement;
const toggle = (env: Env, key: string) => {
    queryButton(env.el, `[data-testid='reminder-${key}'] button`).click();
};

function choose(env: Env, value: string) {
    lead(env.el).value = value;
    lead(env.el).dispatchEvent(new Event("change"));
    env.fixture.detectChanges();
}

afterEach(() => {
    document.documentElement.removeAttribute("data-theme");
});

describe("RemindersSectionComponent (F68 R8-R13)", () => {
    it("ofrece la antelación de 0 a 30 y los cinco interruptores con sus textos y lo confirmado", async () => {
        const env = setup();
        await load(env);
        const options = [...lead(env.el).options].map((option) => option.textContent.trim());
        expect(options).toHaveLength(31);
        expect(options.slice(0, 3)).toEqual(["El mismo día", "1 día antes", "2 días antes"]);
        expect(options.at(-1)).toBe("30 días antes");
        expect(lead(env.el).value).toBe("5");
        expect(env.el.textContent).toContain("Avisarme con anticipación");
        expect(env.el.textContent).toContain("Se avisa cuando la fecha cae entre hoy y los días que elijas.");
        for (const text of [
            "Corte de tarjeta",
            "Antes del día de corte de tus tarjetas.",
            "Fecha límite de pago",
            "Cuando todavía falta pagar el estado de tu tarjeta.",
            "Mensualidades",
            "Solo tarjetas sin día de corte; las demás van en los avisos de corte y de fecha límite.",
            "Pagos recurrentes",
            "Antes de la próxima fecha sin confirmar.",
            "Deudas",
            "Deudas con fecha de vencimiento, por cobrar y por pagar.",
        ]) {
            expect(env.el.textContent).toContain(text);
        }
        expect(states(env.el)).toEqual(["true", "false", "true", "true", "true"]);
    });

    it("guarda al instante solo la clave elegida y muestra el valor mientras tanto, también a la cuenta Lectora", async () => {
        const env = setup();
        await load(env);
        toggle(env, "debtReminders");
        env.fixture.detectChanges();
        expect(states(env.el)[4]).toBe("false");
        const request = env.http.expectOne((item) => item.method === "PATCH");
        expect(request.request.body).toEqual({ debtReminders: false });
        request.flush({ ...SERVER, debtReminders: false });
        await settle(env);
        expect(states(env.el)[4]).toBe("false");
        choose(env, "0");
        const days = env.http.expectOne((item) => item.method === "PATCH");
        expect(days.request.body).toEqual({ reminderLeadDays: 0 });
        days.flush({ ...SERVER, debtReminders: false, reminderLeadDays: 0 });
        await settle(env);
        expect(lead(env.el).value).toBe("0");
    });

    it("si falla vuelve a lo confirmado y avisa con el detalle del servidor", async () => {
        const env = setup();
        await load(env);
        choose(env, "10");
        expect(lead(env.el).value).toBe("10");
        env.http.expectOne((item) => item.method === "PATCH").flush(serverError, { status: 500, statusText: "x" });
        await settle(env);
        expect(lead(env.el).value).toBe("5");
        const messages = env.toasts.toasts().map((toast) => toast.message);
        expect(messages).toHaveLength(1);
        expect(messages[0]).toMatch(/^No pudimos guardar tus recordatorios\. \S/);
    });

    it("cargando muestra el esqueleto y si falla, el error con «Reintentar» y los controles deshabilitados sin valores", async () => {
        const env = setup();
        expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(switches(env.el)).toHaveLength(0);
        await load(env, serverError, 500);
        expect(env.el.textContent).toContain("No pudimos cargar tus recordatorios.");
        expect(lead(env.el).disabled).toBe(true);
        expect(lead(env.el).options).toHaveLength(1);
        expect(switches(env.el).every((item) => item.disabled)).toBe(true);
        expect(states(env.el)).toEqual(["false", "false", "false", "false", "false"]);
        queryButton(env.el, "[data-testid='reminders-load-error'] button").click();
        env.fixture.detectChanges();
        env.http.expectOne(URL).flush(SERVER);
        await settle(env);
        expect(states(env.el)).toEqual(["true", "false", "true", "true", "true"]);
        expect(lead(env.el).disabled).toBe(false);
    });
});
