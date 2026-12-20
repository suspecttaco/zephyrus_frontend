(function () {
    try {
        if (localStorage.getItem("zx.theme") === "dark") {
            document.documentElement.setAttribute("data-theme", "dark");
            var meta = document.querySelector('meta[name="theme-color"]');
            if (meta) {
                meta.setAttribute("content", "#121412");
            }
        }
    } catch (error) {}
})();
