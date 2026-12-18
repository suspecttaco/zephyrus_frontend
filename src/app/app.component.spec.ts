import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { AppComponent } from "./app.component";

describe("AppComponent", () => {
    it("monta el aviso de conexión junto al contenedor de rutas y los avisos", () => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        const fixture = TestBed.createComponent(AppComponent);
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        expect(root.querySelector("zx-connection-banner")).not.toBeNull();
        expect(root.querySelector("router-outlet")).not.toBeNull();
        expect(root.querySelector("zx-toast-host")).not.toBeNull();
    });
});
