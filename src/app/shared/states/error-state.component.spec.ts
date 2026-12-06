import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ApiError, type ApiErrorCode } from "@app/core/api";
import { query } from "@app/testing/dom";
import { ErrorStateComponent } from "./error-state.component";

@Component({
    imports: [ErrorStateComponent],
    template: `
        <zx-error-state
            [error]="error()"
            [retryable]="retryable()"
            [title]="title()"
            [message]="message()"
            [icon]="icon()"
            (retry)="retries.set(retries() + 1)"
        />
    `,
})
class HostComponent {
    readonly error = signal<unknown>(undefined);
    readonly retryable = signal<boolean | undefined>(undefined);
    readonly title = signal<string | undefined>(undefined);
    readonly message = signal<string | undefined>(undefined);
    readonly icon = signal<string | undefined>(undefined);
    readonly retries = signal(0);
}

function setup(error?: unknown) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.error.set(error);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, root };
}

function apiError(code: ApiErrorCode, status = 500) {
    return new ApiError(status, code, "x");
}

describe("ErrorStateComponent", () => {
    it.each([
        ["network_error", "cloud_off", "No hay conexión", "No hay conexión con el servidor. Revisa tu red."],
        ["forbidden", "lock", "No tienes acceso", "No tienes permiso para hacer esto."],
        ["not_found", "search_off", "No encontramos lo que buscas", "No encontramos lo que buscas."],
        [
            "too_many_requests",
            "schedule",
            "Demasiadas solicitudes",
            "Demasiados intentos. Espera un momento e inténtalo de nuevo.",
        ],
        [
            "internal_server_error",
            "error",
            "No pudimos cargar la información",
            "Algo salió mal de nuestro lado. Inténtalo más tarde.",
        ],
    ] as const)("ApiError %s elige icono, título y mensaje", (code, icon, title, message) => {
        const { root } = setup(apiError(code));
        expect(query(root, ".material-symbols-outlined").textContent).toBe(icon);
        expect(query(root, "h2").textContent.trim()).toBe(title);
        expect(query(root, "p").textContent.trim()).toBe(message);
        expect(query(root, ".bg-error-container")).toBeTruthy();
    });

    it("un error que no es ApiError usa el texto genérico", () => {
        const { root } = setup(new Error("x"));
        expect(query(root, "h2").textContent.trim()).toBe("No pudimos cargar la información");
        expect(query(root, "p").textContent.trim()).toBe("Ocurrió un error inesperado.");
    });

    it("«Reintentar» aparece por defecto y emite retry", () => {
        const { fixture, host, root } = setup(apiError("network_error", 0));
        const button = query(root, "button");
        expect(button.textContent.trim()).toBe("Reintentar");
        expect(button.classList.contains("min-h-11")).toBe(true);
        button.click();
        fixture.detectChanges();
        expect(host.retries()).toBe(1);
    });

    it.each(["forbidden", "not_found"] as const)("%s no ofrece reintento por defecto", (code) => {
        const { root } = setup(apiError(code, 403));
        expect(root.querySelector("button")).toBeNull();
    });

    it("retryable explícito manda sobre el valor por defecto", () => {
        const { fixture, host, root } = setup(apiError("forbidden", 403));
        host.retryable.set(true);
        fixture.detectChanges();
        expect(root.querySelector("button")).not.toBeNull();
        host.error.set(apiError("network_error"));
        host.retryable.set(false);
        fixture.detectChanges();
        expect(root.querySelector("button")).toBeNull();
    });

    it("title, message e icon sobrescriben", () => {
        const { fixture, host, root } = setup(apiError("network_error"));
        host.title.set("Título propio");
        host.message.set("Mensaje propio");
        host.icon.set("block");
        fixture.detectChanges();
        expect(query(root, "h2").textContent.trim()).toBe("Título propio");
        expect(query(root, "p").textContent.trim()).toBe("Mensaje propio");
        expect(query(root, ".material-symbols-outlined").textContent).toBe("block");
    });
});
