import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { InstallService, type InstallMode } from "@app/core/install/install.service";
import { PreferencesService } from "@app/core/preferences";
import { ThemeService, type Palette } from "@app/core/theme";
import { ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import { AccountMenuComponent } from "./account-menu.component";

@Component({ imports: [AccountMenuComponent], template: `<zx-account-menu />` })
class HostComponent {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function setup(
    role: GlobalRole = "MEMBER",
    who: { name?: string; household?: string } = { name: "Ana Gómez", household: "Familia Gómez" },
) {
    const mode = signal<InstallMode>("none");
    const install = vi.fn(() => Promise.resolve());
    const dark = signal(false);
    const logout = vi.fn(() => Promise.resolve());
    const setDark = vi.fn((value: boolean) => {
        dark.set(value);
    });
    const palette = signal<Palette>("bosque");
    const setPalette = vi.fn((value: Palette) => {
        palette.set(value);
    });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "perfil", children: [] },
                { path: "novedades", children: [] },
                { path: "comentario", outlet: "modal", children: [] },
                { path: "instalar", outlet: "modal", children: [] },
            ]),
            { provide: AuthService, useValue: { user: signal({ name: who.name }), role: signal(role), logout } },
            {
                provide: ActiveGroup,
                useValue: { active: signal(who.household === undefined ? null : { name: who.household }) },
            },
            { provide: InstallService, useValue: { mode, install } },
            { provide: ThemeService, useValue: { isDark: dark, palette } },
            { provide: PreferencesService, useValue: { setDark, setPalette } },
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
    return { root, flush, logout, setDark, setPalette, dark, mode, install, trigger: query(root, "button") };
}

const panel = () => document.querySelector<HTMLElement>("[data-popover-panel]");

describe("AccountMenuComponent", () => {
    afterEach(() => {
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
        document.body.replaceChildren();
    });

    it("el botón de 44 px dibuja las iniciales, lleva «nombre · rol» y anuncia el panel", async () => {
        const { trigger } = await setup();
        expect(trigger.getAttribute("aria-label")).toBe("Menú de cuenta de Ana Gómez");
        expect(trigger.getAttribute("title")).toBe("Ana Gómez · Miembro");
        expect(trigger.classList.contains("h-11")).toBe(true);
        expect(trigger.classList.contains("w-11")).toBe(true);
        expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
        const face = query(trigger, ".zxam-face");
        expect(face.textContent.trim()).toBe("AG");
        expect([...face.classList]).toEqual(expect.arrayContaining(["bg-primary-container", "border-primary"]));
    });

    it("el panel muestra la identidad, el tema, la paleta, el perfil y Cerrar sesión, en ese orden", async () => {
        const { trigger, flush } = await setup("MEMBER");
        trigger.click();
        await flush();
        const text = (panel()?.textContent ?? "").replace(/\s+/g, " ");
        const expected = [
            "Ana Gómez",
            "Miembro · Familia Gómez",
            "Tema",
            "Claro",
            "Oscuro",
            "Paleta",
            "Bosque y Ámbar",
            "Mi perfil y preferencias",
            "Novedades",
            "Enviar comentario",
            "Cerrar sesión",
        ];
        const positions = expected.map((part) => text.indexOf(part));
        expect(positions.every((position) => position >= 0)).toBe(true);
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
        expect(panel()?.querySelector("[role='switch']")).toBeNull();
        expect(panel()?.querySelector("[role='radiogroup']")?.getAttribute("aria-label")).toBe("Modo de tema");
        expect(document.activeElement?.textContent.trim()).toBe("Claro");
    });

    const installEntry = () =>
        [...(panel()?.querySelectorAll<HTMLElement>(".zxam-actions > *") ?? [])].find((item) =>
            item.textContent.includes("Instalar la app"),
        );

    it("sin instalación posible no hay entrada «Instalar la app» (R6)", async () => {
        const { trigger, flush } = await setup();
        trigger.click();
        await flush();
        expect(installEntry()).toBeUndefined();
    });

    it("en modo nativo la entrada abre el diálogo del navegador, cierra el panel y desaparece con el modo (R3, R4)", async () => {
        const { trigger, flush, mode, install } = await setup();
        mode.set("native");
        trigger.click();
        await flush();
        const entry = installEntry();
        expect(entry?.tagName).toBe("BUTTON");
        expect(entry?.previousElementSibling?.textContent).toContain("Enviar comentario");
        entry?.click();
        await flush();
        expect(install).toHaveBeenCalledTimes(1);
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        mode.set("none");
        trigger.click();
        await flush();
        expect(installEntry()).toBeUndefined();
    });

    it("en iOS la entrada enlaza al modal de pasos (R5)", async () => {
        const { trigger, flush, mode, install } = await setup();
        mode.set("ios");
        trigger.click();
        await flush();
        expect(installEntry()?.getAttribute("href")).toBe("/(modal:instalar)");
        installEntry()?.click();
        await flush();
        expect(install).not.toHaveBeenCalled();
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
    });

    it.each(["SYSTEM_ADMIN", "MEMBER", "READER"] as const)(
        "con el rol %s «Novedades» va a /novedades y cierra el panel (F74 R7)",
        async (role) => {
            const { trigger, flush } = await setup(role);
            trigger.click();
            await flush();
            const link = panel()?.querySelector<HTMLAnchorElement>("a[href='/novedades']");
            expect(link?.textContent).toContain("Novedades");
            link?.click();
            await flush();
            expect(trigger.getAttribute("aria-expanded")).toBe("false");
        },
    );

    it("«Mi perfil y preferencias» va a /perfil y cierra el panel", async () => {
        const { trigger, flush } = await setup();
        trigger.click();
        await flush();
        const link = panel()?.querySelector<HTMLAnchorElement>("a[href='/perfil']");
        expect(link?.textContent).toContain("Mi perfil y preferencias");
        link?.click();
        await flush();
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
    });

    it.each(["SYSTEM_ADMIN", "MEMBER", "READER"] as const)(
        "con el rol %s ofrece «Enviar comentario» entre el perfil y Administración y cierra el panel (R1)",
        async (role) => {
            const { trigger, flush } = await setup(role);
            trigger.click();
            await flush();
            const links = [...(panel()?.querySelectorAll("a") ?? [])];
            const hrefs = links.map((link) => link.getAttribute("href"));
            expect(hrefs.slice(0, 3)).toEqual(["/perfil", "/novedades", "/(modal:comentario)"]);
            expect(links[2].textContent).toContain("Enviar comentario");
            links[2].click();
            await flush();
            expect(trigger.getAttribute("aria-expanded")).toBe("false");
        },
    );

    it.each([
        ["sin hogar", { name: "Ana Gómez" }, "Ana Gómez", "Miembro", "Ana Gómez · Miembro"],
        ["sin nombre", { household: "Familia Gómez" }, null, "Miembro · Familia Gómez", "Miembro"],
    ] as const)("%s omite la parte ausente sin separadores sueltos", async (_case, who, name, identity, title) => {
        const { trigger, flush } = await setup("MEMBER", who);
        expect(trigger.getAttribute("title")).toBe(title);
        trigger.click();
        await flush();
        const lines = [...(panel()?.querySelectorAll("p") ?? [])].map((line) => line.textContent.trim());
        expect(lines).toEqual(name === null ? [identity] : [name, identity]);
    });

    it("el administrador del sistema ve solo su rol, sin el hogar activo en la identidad ni en el title", async () => {
        const { trigger, flush } = await setup("SYSTEM_ADMIN");
        expect(trigger.getAttribute("title")).toBe("Administrador del sistema");
        trigger.click();
        await flush();
        const lines = [...(panel()?.querySelectorAll("p") ?? [])].map((line) => line.textContent.trim());
        expect(lines).toEqual(["Ana Gómez", "Administrador del sistema"]);
        expect(panel()?.textContent).not.toContain("Familia Gómez");
    });

    it.each([
        ["SYSTEM_ADMIN", 1],
        ["MEMBER", 0],
        ["READER", 0],
    ] as const)("con el rol %s hay %i enlaces a «Administración»", async (role, count) => {
        const { trigger, flush } = await setup(role);
        trigger.click();
        await flush();
        expect(panel()?.querySelectorAll("a[href='/administracion']")).toHaveLength(count);
    });

    it("el control de tema refleja ThemeService.isDark y usa PreferencesService.setDark", async () => {
        const { trigger, flush, setDark, dark } = await setup();
        trigger.click();
        await flush();
        const radio = (label: string) =>
            [...(panel()?.querySelectorAll<HTMLButtonElement>("[role='radio']") ?? [])].find(
                (option) => option.textContent.trim() === label,
            );
        expect(radio("Claro")?.getAttribute("aria-checked")).toBe("true");
        radio("Oscuro")?.click();
        await flush();
        expect(setDark).toHaveBeenCalledWith(true);
        expect(dark()).toBe(true);
        expect(radio("Oscuro")?.getAttribute("aria-checked")).toBe("true");
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
    });

    it("la fila «Paleta» nombra la activa y elegir otra usa setPalette sin cerrar el panel (F61 R8, R12)", async () => {
        const { trigger, flush, setPalette } = await setup();
        trigger.click();
        await flush();
        const group = panel()?.querySelector("[role='radiogroup'][aria-label='Paleta de colores']");
        const options = [...(group?.querySelectorAll<HTMLButtonElement>("[role='radio']") ?? [])];
        const name = () => panel()?.querySelector("[data-testid='palette-name']");
        expect(options.map((option) => option.getAttribute("aria-label"))).toEqual([
            "Bosque y Ámbar",
            "Marino y Terracota",
            "Arcilla y Salvia",
            "Ciruela y Turquesa",
        ]);
        expect(name()?.textContent.trim()).toBe("Bosque y Ámbar");
        expect(name()?.classList.contains("zx-value-flash")).toBe(false);
        options[3].click();
        await flush();
        expect(setPalette).toHaveBeenCalledExactlyOnceWith("ciruela");
        expect(name()?.textContent.trim()).toBe("Ciruela y Turquesa");
        expect(name()?.classList.contains("zx-value-flash")).toBe(true);
        expect(options[3].getAttribute("aria-checked")).toBe("true");
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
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
