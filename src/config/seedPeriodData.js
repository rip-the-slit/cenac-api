import fs from "node:fs";
import GradeService from "../services/GradeService.js";
import GuardianService from "../services/GuardianService.js";
import PeriodService from "../services/PeriodService.js";
import getRelativeFilePath from "./getRelativeFilePath.js";
import defaultSubjectsByYear from "./defaultSubjectsByYear.js";

const PERIOD_ID = "2026";

export default function seedPeriodData() {
  const periods = PeriodService.getPeriodList();
  const period = periods.find(({ id }) => String(id) === PERIOD_ID);
  if (period ? period.status !== "new" : !PeriodService.isPeriodListAddable(periods)) return;

  const rosterFile = [
    "period-roster.json",
    getRelativeFilePath(import.meta.url, "../../period-roster.json"),
  ].find((filename) => fs.existsSync(filename));
  if (!rosterFile) {
    if (periods.length === 0) {
      const date = new Date()
      PeriodService.addPeriod({ startYear: date.getFullYear(), endYear: date.getFullYear() + 1, openingDate: `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`}, 1);
    }
    return;
  }
  const roster = JSON.parse(fs.readFileSync(rosterFile, "utf8"));
  const { students: rosterStudents, guardians = [], grades = [] } = Array.isArray(roster)
    ? { students: roster }
    : roster;
  if (!Array.isArray(rosterStudents) || !Array.isArray(guardians) || !Array.isArray(grades)) {
    throw new Error("La lista del periodo debe contener arreglos de estudiantes, representantes y calificaciones.");
  }
  const students = rosterStudents.map((student) => ({
    ...student,
    birthDate: student.birthDate ?? null,
    birthPlace: student.birthPlace ?? null,
  }));

  if (!period) {
    PeriodService.addPeriod({ startYear: 2026, endYear: 2027, openingDate: "2026-09-15" }, 1);
  }

  for (const guardian of guardians) {
    try {
      GuardianService.createGuardian(guardian);
    } catch (error) {
      if (error.status !== 409) throw error;
    }
  }
  PeriodService.loadPeriodData(PERIOD_ID, students, defaultSubjectsByYear);
  if (grades.length > 0) GradeService.loadGrades(PERIOD_ID, grades);
}
