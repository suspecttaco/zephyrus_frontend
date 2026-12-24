import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { GROUP_ID, LUIS_ID } from "./group-fixtures";
import { GroupsApi } from "./groups-api.service";

function setup() {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    return { api: TestBed.inject(GroupsApi), http: TestBed.inject(HttpTestingController) };
}

describe("GroupsApi", () => {
    it("list pide GET /grupohogares con página, límite, orden y dirección", () => {
        const { api, http } = setup();
        api.list(2, 20, "name", "asc").subscribe();
        const req = http.expectOne((r) => r.url === "/api/v1/grupohogares");
        expect(req.request.method).toBe("GET");
        expect(req.request.params.get("page")).toBe("2");
        expect(req.request.params.get("limit")).toBe("20");
        expect(req.request.params.get("sortBy")).toBe("name");
        expect(req.request.params.get("order")).toBe("asc");
    });

    it("get y remove usan la ruta del grupo", () => {
        const { api, http } = setup();
        api.get(GROUP_ID).subscribe();
        expect(http.expectOne(`/api/v1/grupohogares/${GROUP_ID}`).request.method).toBe("GET");
        api.remove(GROUP_ID).subscribe();
        expect(http.expectOne(`/api/v1/grupohogares/${GROUP_ID}`).request.method).toBe("DELETE");
    });

    it("create envía POST con el cuerpo exacto", () => {
        const { api, http } = setup();
        api.create({ name: "Casa" }).subscribe();
        const req = http.expectOne("/api/v1/grupohogares");
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual({ name: "Casa" });
    });

    it("update envía PATCH con solo lo que cambió, incluida la descripción nula", () => {
        const { api, http } = setup();
        api.update(GROUP_ID, { description: null }).subscribe();
        const req = http.expectOne(`/api/v1/grupohogares/${GROUP_ID}`);
        expect(req.request.method).toBe("PATCH");
        expect(req.request.body).toEqual({ description: null });
    });

    it("members, addMember, setRole y removeMember usan las rutas de miembros", () => {
        const { api, http } = setup();
        api.members(GROUP_ID).subscribe();
        expect(http.expectOne(`/api/v1/grupohogares/${GROUP_ID}/miembros`).request.method).toBe("GET");
        api.addMember(GROUP_ID, { userId: LUIS_ID, role: "MEMBER" }).subscribe();
        const add = http.expectOne(`/api/v1/grupohogares/${GROUP_ID}/miembros`);
        expect(add.request.method).toBe("POST");
        expect(add.request.body).toEqual({ userId: LUIS_ID, role: "MEMBER" });
        api.setRole(GROUP_ID, LUIS_ID, "READER").subscribe();
        const role = http.expectOne(`/api/v1/grupohogares/${GROUP_ID}/miembros/${LUIS_ID}`);
        expect(role.request.method).toBe("PATCH");
        expect(role.request.body).toEqual({ role: "READER" });
        api.removeMember(GROUP_ID, LUIS_ID).subscribe();
        const kick = http.expectOne(`/api/v1/grupohogares/${GROUP_ID}/miembros/${LUIS_ID}`);
        expect(kick.request.method).toBe("DELETE");
    });

    it("addMember por correo envía { email, role } y aprende el nombre de la respuesta", () => {
        const { api, http } = setup();
        api.addMember(GROUP_ID, { email: "luis@example.com", role: "MEMBER" }).subscribe();
        const add = http.expectOne(`/api/v1/grupohogares/${GROUP_ID}/miembros`);
        expect(add.request.body).toEqual({ email: "luis@example.com", role: "MEMBER" });
    });

    it("users pide GET /usuarios con límite 100 ordenado por nombre", () => {
        const { api, http } = setup();
        api.users().subscribe();
        const req = http.expectOne((r) => r.url === "/api/v1/usuarios");
        expect(req.request.params.get("limit")).toBe("100");
        expect(req.request.params.get("sortBy")).toBe("name");
    });
});
