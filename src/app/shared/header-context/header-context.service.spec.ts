import { TestBed } from "@angular/core/testing";
import { HeaderContext } from "./header-context.service";

const detail = { title: "Nómina Ana", backLabel: "Volver a cuentas", backLink: "/cuentas" };

describe("HeaderContext", () => {
    it("empieza vacío y al conectar publica el título y el regreso", () => {
        const context = TestBed.inject(HeaderContext);
        expect(context.value()).toBeNull();
        context.connect(detail);
        expect(context.value()).toEqual(detail);
    });

    it("al soltar vuelve a vacío", () => {
        const context = TestBed.inject(HeaderContext);
        const release = context.connect(detail);
        release();
        expect(context.value()).toBeNull();
    });

    it("soltar una conexión vieja no borra la vigente", () => {
        const context = TestBed.inject(HeaderContext);
        const first = context.connect(detail);
        const second = { ...detail, title: "Cartera" };
        context.connect(second);
        first();
        expect(context.value()).toBe(second);
    });

    it("conserva la acción de la vista conectada", () => {
        const context = TestBed.inject(HeaderContext);
        const action = { label: "Nuevo pago", icon: "add", link: "/pagos-recurrentes/nuevo" };
        context.connect({ ...detail, action });
        expect(context.value()?.action).toBe(action);
    });
});
