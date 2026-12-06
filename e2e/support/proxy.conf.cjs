module.exports = {
    "/api": {
        target: `http://localhost:${process.env.E2E_BACKEND_PORT ?? "3000"}`,
        secure: false,
        ws: true,
    },
};
