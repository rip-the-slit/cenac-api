import express from "express";
import { configDotenv } from "dotenv";
import router from "./routes/index.js";
import getRelativeFilePath from "./config/getRelativeFilePath.js";
import db from "./config/db.js";
import seedPeriodData from "./config/seedPeriodData.js";
import openUrl from "./config/openUrl.js";

configDotenv({ quiet: true });
const isTesting = process.env.NODE_ENV === "test";
const PORT = 3000;
const app = express();
const notFoundHandler = (req, res) => {
  res.status(404).json({ error: "Ruta no encontrada" });
};

app.use(express.json());
app.use("/api", router, notFoundHandler);
app.use("/", express.static(getRelativeFilePath(import.meta.url, "../public")));

app.get("/*", (req, res) => {
  res.sendFile(getRelativeFilePath(import.meta.url, "../public/index.html"));
});

app.use(notFoundHandler);
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Error interno del servidor" });
});

if (!isTesting) {
  db.transaction(() => seedPeriodData());
  const server = app.listen(PORT, () => {
    const url = `http://localhost:${PORT}/`;
    console.log(`Cenac JGR se inició en ${url}`);
    openUrl(url);
  });
  server.on("error", (error) => {
    console.error(`No se logró iniciar Cenac JGR: ${error.message}`);
    db.close();
    process.exitCode = 1;
  });
  server.once("close", () => db.close());
  process.once("SIGINT", () => server.close());
  process.once("SIGTERM", () => server.close());
}

export default app;
