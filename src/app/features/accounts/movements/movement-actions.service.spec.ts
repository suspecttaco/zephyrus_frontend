import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ConfirmDialogService, ModalOutcome, ToastService } from "@app/shared";
import { movement, OTHER_ID } from "./movement-fixtures";
import { MovementActions } from "./movement-actions.service";

function setup(confirmed = true) {
    const confirm = vi.fn().mockResolvedValue(confirmed);
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { accessToken: () => "aaa.bbb.ccc", handleUnauthorized: vi.fn() } },
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    return {
        confirm,
        actions: TestBed.inject(MovementActions),
        http: TestBed.inject(HttpTestingController),
        toasts: TestBed.inject(ToastService),
    };
}

const URL = (id: string, accountId: string) => `/api/v1/cuentas/${accountId}/movimientos/${id}`;
const flushError = (status: number, code: string) => ({
    body: { error: { code, message: "x" } },
    init: { status, statusText: "e" },
});

async function tick() {
    await new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach(() => {
    TestBed.inject(ToastService).clear();
});

describe("MovementActions.remove", () => {
    it("pide confirmación destructiva con nombre y monto, y borra en la cuenta dueña", async () => {
        const { actions, confirm, http, toasts } = setup();
        const target = movement({ description: "Súper", amountInCents: 125_000 });
        const result = actions.remove(target);
        await tick();
        expect(confirm).toHaveBeenCalledWith(
            expect.objectContaining({
                destructive: true,
                message: "Se eliminará «Súper» por $1,250.00. Es irreversible y actualiza el saldo de tus cuentas.",
            }),
        );
        const req = http.expectOne(URL(target.id, target.accountId));
        expect(req.request.method).toBe("DELETE");
        req.flush(null, { status: 204, statusText: "No Content" });
        expect(await result).toBe("deleted");
        expect(toasts.toasts().map((toast) => toast.message)).toEqual(["Movimiento eliminado."]);
    });

    it("si la persona cancela no llama a la API", async () => {
        const { actions, http } = setup(false);
        expect(await actions.remove(movement())).toBe("cancelled");
        http.expectNone(() => true);
    });

    it("una transferencia no pregunta ni llama a la API", async () => {
        const { actions, confirm, http } = setup();
        expect(await actions.remove(movement({ type: "TRANSFER", destinationAccountId: OTHER_ID }))).toBe("blocked");
        expect(confirm).not.toHaveBeenCalled();
        http.expectNone(() => true);
    });

    it("un 409 muestra el conflicto de regla de negocio y no reporta borrado", async () => {
        const { actions, http, toasts } = setup();
        const target = movement();
        const result = actions.remove(target);
        await tick();
        const { body, init } = flushError(409, "conflict");
        http.expectOne(URL(target.id, target.accountId)).flush(body, init);
        expect(await result).toBe("failed");
        expect(toasts.toasts()[0]?.message).toContain("no se puede eliminar");
    });

    it("un 404 avisa que el movimiento ya no existe", async () => {
        const { actions, http, toasts } = setup();
        const target = movement();
        const result = actions.remove(target);
        await tick();
        const { body, init } = flushError(404, "not_found");
        http.expectOne(URL(target.id, target.accountId)).flush(body, init);
        expect(await result).toBe("failed");
        expect(toasts.toasts()[0]?.message).toBe("El movimiento ya no existe.");
    });

    it("un segundo disparo del mismo movimiento mientras corre no abre otra confirmación", async () => {
        const { actions, confirm } = setup(false);
        const target = movement();
        const first = actions.remove(target);
        const second = await actions.remove(target);
        await first;
        expect(second).toBe("cancelled");
        expect(confirm).toHaveBeenCalledOnce();
    });
});

describe("MovementActions.remove: aviso a las vistas abiertas", () => {
    it("tras borrar emite `movement-removed` con el id del movimiento", async () => {
        const { actions, http } = setup();
        const target = movement();
        const result = actions.remove(target);
        await tick();
        http.expectOne(URL(target.id, target.accountId)).flush(null, { status: 204, statusText: "No Content" });
        expect(await result).toBe("deleted");
        expect(TestBed.inject(ModalOutcome).last()).toEqual({ type: "movement-removed", id: target.id });
    });

    it("si se cancela la confirmación o falla el borrado no emite nada", async () => {
        const cancelled = setup(false);
        expect(await cancelled.actions.remove(movement())).toBe("cancelled");
        expect(TestBed.inject(ModalOutcome).last()).toBeNull();
    });
});
