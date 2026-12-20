import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { PreferencesService } from "@app/core/preferences";
import { ThemeService } from "@app/core/theme";
import { ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import { AccountMenuComponent } from "./account-menu.component";

@Component({ imports: [AccountMenuComponent], template: `<zx-account-menu />` })
class HostComponent {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function setup(role: GlobalRole = "MEMBER") {
    const dark = signal(false);
    const logout = vi.fn(() => Promise.resolve());
    const setDark = vi.fn((value: boolean) => {
        dark.set(value);
    });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: AuthService, useValue: { user: signal({ name: "Ana Gómez" }), role: signal(role), logout } },
            { provide: ActiveGroup, useValue: { active: signal({ name: "Familia Gómez" }) } },
            { provide: ThemeService, useValue: { isDark: dark } },
            { provide: PreferencesService, useValue: { setDark } },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const app = TestBed.inject(ApplicationRef);
    const flush = async () => {
        app.tick();
        await wait(0);
        app.tick();
    };
    await flush();
    const root = fixture.nativeElement as HTMLElement;
    return { root, flush, logout, setDark, dark, trigger: query(root, "button") };
}

const panel = () => document.querySelector<HTMLElement>("[data-popover-panel]");

describe("AccountMenuComponent", () => {
    afterEach(() => {
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
        document.body.replaceChildren();
    });

    it("el avatar de 44 px se llama «Menú de cuenta de {nombre}» y anuncia el panel", async () => {
        const { trigger } = await setup();
        expect(trigger.getAttribute("aria-label")).toBe("Menú de cuenta de Ana Gómez");
        expect(trigger.classList.contains("h-11")).toBe(true);
        expect(trigger.classList.contains("w-11")).toBe(true);
        expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
        expect(trigger.textContent.trim()).toBe("AG");
    });

    it("el panel muestra nombre, rol y hogar activo, Perfil, el interruptor de tema y Cerrar sesión", async () => {
        const { trigger, flush } = await setup("MEMBER");
        trigger.click();
        await flush();
        const text = panel()?.textContent ?? "";
        expect(text).toContain("Ana Gómez");
        expect(text).toContain("Miembro · Familia Gómez");
        expect(panel()?.querySelector("a[href='/perfil']")?.textContent.trim()).toContain("Perfil");
        expect(panel()?.querySelector("[role='switch']")).not.toBeNull();
        expect(text).toContain("Tema oscuro");
        expect(text).toContain("Cerrar sesión");
        expect(document.activeElement?.getAttribute("href")).toBe("/perfil");
    });

    it.each([
        ["HOUSEHOLD_ADMIN", 1],
        ["MEMBER", 0],
        ["READER", 0],
    ] as const)("con el rol %s hay %i enlaces a «Administración»", async (role, count) => {
        const { trigger, flush } = await setup(role);
        trigger.click();
        await flush();
        expect(panel()?.querySelectorAll("a[href='/administracion']")).toHaveLength(count);
    });

    it("el interruptor refleja ThemeService.isDark y usa PreferencesService.setDark", async () => {
        const { trigger, flush, setDark, dark } = await setup();
        trigger.click();
        await flush();
        const toggle = () => panel()?.querySelector<HTMLButtonElement>("[role='switch']");
        expect(toggle()?.getAttribute("aria-checked")).toBe("false");
        toggle()?.click();
        await flush();
        expect(setDark).toHaveBeenCalledWith(true);
        expect(dark()).toBe(true);
        expect(toggle()?.getAttribute("aria-checked")).toBe("true");
    });

    it("Cerrar sesión cierra la sesión, avisa «Cerraste sesión.» y cierra el panel", async () => {
        const { trigger, flush, logout } = await setup();
        trigger.click();
        await flush();
        const signOut = [...(panel()?.querySelectorAll("button") ?? [])].find((b) =>
            b.textContent.includes("Cerrar sesión"),
        );
        signOut?.click();
        await flush();
        expect(logout).toHaveBeenCalledTimes(1);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        ).toEqual(["Cerraste sesión."]);
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
    });
});
