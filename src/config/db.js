import fs from "node:fs";
import path from "node:path";
import createDatabase from "./sqliteDatabase.js";
import getRelativeFilePath from "./getRelativeFilePath.js";

const isTesting = process.env.NODE_ENV === "test";
const filename = path.resolve("cenac.db");
const legacyFilename = path.resolve("students.db");

if (!isTesting && !fs.existsSync(filename) && fs.existsSync(legacyFilename)) {
  if (["-journal", "-wal", "-shm"].some((suffix) => fs.existsSync(legacyFilename + suffix))) {
    throw new Error("Cierre la versión anterior y recupere students.db antes de migrar a cenac.db.");
  }
  try {
    fs.copyFileSync(legacyFilename, filename, fs.constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}

const db = createDatabase(isTesting ? ":memory:" : filename);

try {
  db.transaction(() => {
    for (const filename of ["tableCreation.sql", "initData.sql"]) {
      db.exec(fs.readFileSync(getRelativeFilePath(import.meta.url, `./${filename}`), "utf8"));
    }
  });
} catch (error) {
  db.close();
  throw error;
}

export default db;
