// Vercel entry point: the whole Express API runs as one serverless function.
const { openDb } = require("../server/src/db");
const { createApp } = require("../server/src/app");

module.exports = createApp(openDb());
