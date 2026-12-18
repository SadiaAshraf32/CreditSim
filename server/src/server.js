require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const path = require("path");
const fs = require("fs");
const { openDb } = require("./db");
const { createApp } = require("./app");

const db = openDb();
const port = process.env.PORT || 4000;
// Deployment: if the frontend was built (client/dist), serve it from this same server,
// so one service hosts both the website and the API.
const dist = path.join(__dirname, "..", "..", "client", "dist");
const app = createApp(db, { staticDir: fs.existsSync(path.join(dist, "index.html")) ? dist : null });

app.listen(port, () => console.log(`CreditSim running on port ${port}`));
