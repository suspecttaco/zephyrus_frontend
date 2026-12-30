import { Location } from "@angular/common";
import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { group, GROUP_ID, groupPage } from "@app/core/groups/group-fixtures";
import type { Group } from "@app/core/groups";
import { baseProviders, failure, GROUPS_URL, resetBody, testAuth } from "../groups-testing";
import routes from "./legacy-categories.routes";

async function go(url: string, answer: Group[] | "fail") {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "categorias", children: routes },
                { path: "grupo", children: [] },
                { path: "grupo/:id/ajustes", children: [] },
            ]),
            ...baseProviders(testAuth(), vi.fn()),
        ],
    });
    const router = TestBed.inject(Router);
    const http = TestBed.inject(HttpTestingController);
    const done = router.navigateByUrl(url);
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    const request = http.expectOne((r) => r.url === GROUPS_URL);
    if (answer === "fail") {
        const down = failure(500, "internal_server_error");
        request.flush(down.body, down.init);
    } else {
        request.flush(groupPage(answer));
    }
    TestBed.tick();
    await done;
    return { router, location: TestBed.inject(Location) };
}

afterEach(() => {
    resetBody();
});

describe("/categorias (R6)", () => {
    it.each(["/categorias", "/categorias?q=ali&pagina=2", "/categorias/lo/que/sea"])(
        "%s va a la sección de categorías del grupo activo",
        async (url) => {
            const { router, location } = await go(url, [group()]);
            expect(router.url).toBe(`/grupo/${GROUP_ID}/ajustes#categorias`);
            expect(location.path(true)).toBe(`/grupo/${GROUP_ID}/ajustes#categorias`);
        },
    );

    it("sin ningún grupo va a la lista de grupos", async () => {
        const { router } = await go("/categorias", []);
        expect(router.url).toBe("/grupo");
    });

    it("si la lista de grupos falla va a la lista de grupos", async () => {
        const { router } = await go("/categorias", "fail");
        expect(router.url).toBe("/grupo");
    });
});
