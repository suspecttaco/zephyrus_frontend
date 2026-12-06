import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import { UserBlockComponent } from "./user-block.component";

@Component({ imports: [UserBlockComponent], template: `<zx-user-block />` })
class HostComponent {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function setup() {
    const auth = {
        user: signal({ id: "1", name: "Ana López", email: "ana@example.com", role: "HOUSEHOLD_ADMIN" }),
        role: signal("HOUSEHOLD_ADMIN"),
        logout: vi.fn(() => Promise.resolve()),
    };
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthService, useValue: auth }] });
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
    return { auth, flush, root, trigger: query(root, "button"), toasts: TestBed.inject(ToastService) };
}

const panel = () => document.querySelector<HTMLElement>("[data-popover-panel]");

function signOutButton(): HTMLButtonElement {
    const found = [...document.querySelectorAll<HTMLButtonElement>("[data-popover-panel] button")].find((button) =>
        button.textContent.includes("Cerrar sesión"),
    );
    if (!found) {
        throw new Error("No se encontró «Cerrar sesión»");
    }
    return found;
}

describe("UserBlockComponent", () => {
    afterEach(() => {
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
    });

    it("es un botón con avatar, nombre y rol, sin enlace a /perfil", async () => {
        const { root, trigger } = await setup();
        expect(root.querySelector("a")).toBeNull();
        expect(trigger.querySelector("zx-avatar")?.textContent.trim()).toBe("AL");
        expect(trigger.textContent).toContain("Ana López");
        expect(trigger.textContent).toContain("Administrador del hogar");
    });

    it("anuncia el menú: nombre accesible, aria-haspopup, aria-expanded, 44 px y foco visible", async () => {
        const { trigger, flush } = await setup();
        expect(trigger.getAttribute("aria-label")).toBe("Menú de cuenta de Ana López");
        expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(trigger.classList.contains("min-h-11")).toBe(true);
        expect(trigger.classList.contains("focus-visible:ring-2")).toBe(true);
        trigger.click();
        await flush();
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
    });

    it("trunca nombre y rol con title", async () => {
        const { root } = await setup();
        const truncated = [...root.querySelectorAll(".truncate")];
        expect(truncated.map((node) => node.getAttribute("title"))).toEqual(["Ana López", "Administrador del hogar"]);
    });

    it("el menú ofrece «Perfil» (enlace a /perfil) y «Cerrar sesión», ambos de al menos 44 px", async () => {
        const { trigger, flush } = await setup();
        trigger.click();
        await flush();
        const link = query(document, "[data-popover-panel] a");
        expect(link.getAttribute("href")).toBe("/perfil");
        expect(link.textContent).toContain("Perfil");
        expect(link.classList.contains("min-h-11")).toBe(true);
        const signOut = signOutButton();
        expect(signOut.classList.contains("min-h-11")).toBe(true);
        expect(signOut.classList.contains("text-error")).toBe(true);
    });

    it("«Cerrar sesión» llama a logout y muestra el aviso sin esperar al servidor", async () => {
        const { auth, flush, trigger, toasts } = await setup();
        auth.logout.mockReturnValue(new Promise(() => undefined));
        trigger.click();
        await flush();
        signOutButton().click();
        expect(auth.logout).toHaveBeenCalledTimes(1);
        expect(toasts.toasts().map((t) => [t.variant, t.message])).toEqual([["success", "Cerraste sesión."]]);
    });

    it("con teclado el foco entra a «Perfil» y Escape lo devuelve al botón", async () => {
        const { flush, trigger } = await setup();
        trigger.focus();
        trigger.click();
        await flush();
        expect(document.activeElement).toBe(panel()?.querySelector("a"));
        panel()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await flush();
        expect(document.activeElement).toBe(trigger);
    });
});
