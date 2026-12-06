import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { routes } from "@app/app.routes";
import { WelcomeComponent } from "./welcome.component";

describe("WelcomeComponent", () => {
    it("renderiza el nombre y el icono con la clase de la fuente de iconos", () => {
        const fixture = TestBed.createComponent(WelcomeComponent);
        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector("h1")?.textContent).toBe("Zephyrus");
        const icon = el.querySelector(".material-symbols-outlined");
        expect(icon?.textContent.trim()).toBe("account_balance_wallet");
    });

    it("usa utilidades de Tailwind basadas en tokens", () => {
        const fixture = TestBed.createComponent(WelcomeComponent);
        const main = (fixture.nativeElement as HTMLElement).querySelector("main");
        expect(main?.classList.contains("bg-background")).toBe(true);
        expect(main?.classList.contains("text-on-background")).toBe(true);
    });
});

describe("app.routes", () => {
    it("declara / con carga diferida", () => {
        const root = routes.find((route) => route.path === "");
        expect(root?.loadChildren).toBeTypeOf("function");
        expect(root?.component).toBeUndefined();
    });

    it("navegar a / carga WelcomeComponent", async () => {
        TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
        const harness = await RouterTestingHarness.create();
        const component = await harness.navigateByUrl("/", WelcomeComponent);
        expect(component).toBeInstanceOf(WelcomeComponent);
    });
});
