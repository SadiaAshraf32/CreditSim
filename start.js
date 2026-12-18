// One command to run CreditSim: installs what is missing, starts the backend and the frontend,
// and opens the browser by itself.   Usage (inside the "app" folder):  npm start
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const server = path.join(__dirname, "server");
const client = path.join(__dirname, "client");
const run = (cwd, cmd) => spawnSync(cmd, { cwd, stdio: "inherit", shell: true });

for (const dir of [server, client]) {
  if (!fs.existsSync(path.join(dir, "node_modules"))) {
    console.log(`\nInstalling ${path.basename(dir)} (first time only, please wait)...\n`);
    if (run(dir, "npm install").status !== 0) { console.error("npm install failed."); process.exit(1); }
  }
}

// create server/.env with a random secret the first time
const envFile = path.join(server, ".env");
if (!fs.existsSync(envFile)) {
  const secret = require("crypto").randomBytes(32).toString("hex");
  const text = fs.readFileSync(path.join(server, ".env.example"), "utf8").replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`);
  fs.writeFileSync(envFile, text);
  console.log("Created server/.env with a random JWT_SECRET.");
}

const children = [
  spawn("npm start", { cwd: server, stdio: "inherit", shell: true }),
  spawn("npm run dev", { cwd: client, stdio: "inherit", shell: true }),
];
const stop = () => { children.forEach((c) => { try { c.kill(); } catch {} }); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
children.forEach((c) => c.on("exit", (code) => { if (code) { console.error("A process stopped. Closing."); stop(); } }));
