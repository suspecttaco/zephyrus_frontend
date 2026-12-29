import { codeFromFragment, codeFromInput, invitationLink } from "./invitation-link";

describe("enlace de invitación", () => {
    it("pone el código en el fragmento", () => {
        expect(invitationLink("https://app.example", "ABCD-EFGH-JKMN")).toBe(
            "https://app.example/invitacion#codigo=ABCD-EFGH-JKMN",
        );
    });

    it.each([
        ["codigo=ABCD-EFGH-JKMN", "ABCD-EFGH-JKMN"],
        ["codigo=%20abcd%20", "abcd"],
        ["codigo=", null],
        [`codigo=${"A".repeat(41)}`, null],
        ["otra=1", null],
        [null, null],
    ])("lee el código del fragmento %j", (fragment, code) => {
        expect(codeFromFragment(fragment)).toBe(code);
    });

    it.each([
        ["  abcd-efgh-jkmn ", "abcd-efgh-jkmn"],
        ["https://app.example/invitacion#codigo=ABCD-EFGH-JKMN", "ABCD-EFGH-JKMN"],
        ["app.example/invitacion?codigo=ABCD&x=1", "ABCD"],
        ["#codigo=%E0%A4%A", "%E0%A4%A"],
        ["", ""],
    ])("acepta lo escrito o pegado %j", (text, code) => {
        expect(codeFromInput(text)).toBe(code);
    });
});
