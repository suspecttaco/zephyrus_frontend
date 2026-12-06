import { ApplicationRef, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { ConfirmDialogService } from "./confirm-dialog.service";

@Component({ template: "<p>Página</p>" })
class PageComponent {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function setup() {
    TestBed.configureTestingModule({
        providers: [provideRouter([{ path: "otra", component: PageComponent }])],
    });
    const opener = document.createElement("button");
    opener.textContent = "Abrir";
    document.body.append(opener);
    opener.focus();
    const app = TestBed.inject(ApplicationRef);
    const flush = async () => {
        app.tick();
        await wait(0);
        app.tick();
    };
    return { service: TestBed.inject(ConfirmDialogService), opener, flush };
}

const OPTIONS = {
    title: "¿Descartar?",
    message: "Se perderán los cambios.",
    confirmLabel: "Descartar",
    cancelLabel: "Seguir editando",
    destructive: true,
};

const dialog = () => document.querySelector<HTMLElement>(".cdk-dialog-container");
const button = (text: string) =>
    [...document.querySelectorAll<HTMLButtonElement>("zx-confirm-dialog button")].find(
        (candidate) => candidate.textContent.trim() === text,
    );

describe("ConfirmDialogService", () => {
    afterEach(() => {
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
        document.body.querySelectorAll(":scope > button").forEach((node) => {
            node.remove();
        });
    });

    it("resuelve true solo con el botón de confirmar", async () => {
        const { service, flush } = setup();
        const result = service.confirm(OPTIONS);
        await flush();
        button("Descartar")?.click();
        expect(await result).toBe(true);
    });

    it("«Cancelar» (con su etiqueta) resuelve false", async () => {
        const { service, flush } = setup();
        const result = service.confirm(OPTIONS);
        await flush();
        button("Seguir editando")?.click();
        expect(await result).toBe(false);
    });

    it("la etiqueta de cancelar por defecto es «Cancelar»", async () => {
        const { service, flush } = setup();
        const result = service.confirm({ title: "t", message: "m", confirmLabel: "Sí" });
        await flush();
        expect(button("Cancelar")).toBeDefined();
        button("Cancelar")?.click();
        expect(await result).toBe(false);
    });

    it("Escape resuelve false", async () => {
        const { service, flush } = setup();
        const result = service.confirm(OPTIONS);
        await flush();
        dialog()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        expect(await result).toBe(false);
    });

    it("el clic en el velo resuelve false", async () => {
        const { service, flush } = setup();
        const result = service.confirm(OPTIONS);
        await flush();
        document.querySelector<HTMLElement>(".cdk-overlay-backdrop")?.click();
        expect(await result).toBe(false);
    });

    it("navegar resuelve false", async () => {
        const { service, flush } = setup();
        const result = service.confirm(OPTIONS);
        await flush();
        await TestBed.inject(Router).navigateByUrl("/otra");
        await flush();
        expect(await result).toBe(false);
    });

    it("destructivo: alertdialog, icono delete_forever en text-error, confirmar destructivo y foco inicial en Cancelar", async () => {
        const { service, flush } = setup();
        const result = service.confirm(OPTIONS);
        await flush();
        await wait(20);
        expect(dialog()?.getAttribute("role")).toBe("alertdialog");
        expect(dialog()?.getAttribute("aria-modal")).toBe("true");
        const icon = document.querySelector(".material-symbols-outlined");
        expect(icon?.textContent.trim()).toBe("delete_forever");
        expect(icon?.classList.contains("text-error")).toBe(true);
        expect(button("Descartar")?.classList.contains("bg-error")).toBe(true);
        expect(document.activeElement).toBe(button("Seguir editando"));
        button("Seguir editando")?.click();
        await result;
    });

    it("no destructivo: role=dialog y confirmar primario", async () => {
        const { service, flush } = setup();
        const result = service.confirm({ title: "t", message: "m", confirmLabel: "Aceptar" });
        await flush();
        expect(dialog()?.getAttribute("role")).toBe("dialog");
        expect(button("Aceptar")?.classList.contains("bg-primary")).toBe(true);
        expect(document.querySelector("zx-confirm-dialog .material-symbols-outlined")).toBeNull();
        button("Aceptar")?.click();
        expect(await result).toBe(true);
    });

    it("enlaza aria-labelledby y aria-describedby con el título y el mensaje", async () => {
        const { service, flush } = setup();
        const result = service.confirm(OPTIONS);
        await flush();
        const title = document.getElementById(dialog()?.getAttribute("aria-labelledby") ?? "");
        const message = document.getElementById(dialog()?.getAttribute("aria-describedby") ?? "");
        expect(title?.textContent.trim()).toBe("¿Descartar?");
        expect(message?.textContent.trim()).toBe("Se perderán los cambios.");
        button("Seguir editando")?.click();
        await result;
    });

    it("restaura el foco al elemento que lo abrió", async () => {
        const { service, opener, flush } = setup();
        const result = service.confirm(OPTIONS);
        await flush();
        expect(document.activeElement).not.toBe(opener);
        button("Seguir editando")?.click();
        await result;
        await flush();
        expect(document.activeElement).toBe(opener);
    });

    it("los botones miden al menos 44 px (min-h-11) y el panel se limita a max-w-md", async () => {
        const { service, flush } = setup();
        const result = service.confirm(OPTIONS);
        await flush();
        for (const text of ["Descartar", "Seguir editando"]) {
            expect(button(text)?.classList.contains("min-h-11")).toBe(true);
        }
        const panel = document.querySelector("zx-confirm-dialog");
        expect(panel?.classList.contains("max-w-md")).toBe(true);
        expect(panel?.className).toContain("w-[calc(100vw-2rem)]");
        button("Seguir editando")?.click();
        await result;
    });
});
