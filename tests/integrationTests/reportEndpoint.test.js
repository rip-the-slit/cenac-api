import supertest from "supertest";
import { Buffer } from "buffer";
import app from "../../src/app";
import JSZip from "jszip";
const agent = supertest.agent(app);

const ROOT = "/api/reports";
const PERIOD_ID = "2110";
const WORD_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const parseBinary = (res, callback) => {
  const chunks = [];
  res.on("data", (chunk) => chunks.push(chunk));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
};
const students = {
  ana: "V-11000001",
  bruno: "V-11000002",
  carla: "V-11000003",
};
const previewStudents = Array.from({ length: 57 }, (_, index) => ({
  id: `V-${12000001 + index}`,
  firstName: "Estudiante",
  lastName: `Prueba ${String(index + 1).padStart(2, "0")}`,
  birthDate: "2098-01-01",
  birthPlace: "Caracas",
  _class: { id: "C", year: 1 },
}));

beforeAll(async () => {
  await agent
    .post("/api/users/login")
    .send({ id: 1, password: "1234" })
    .expect(200);

  await agent
    .post("/api/periods")
    .send({
      startYear: Number(PERIOD_ID),
      endYear: Number(PERIOD_ID) + 1,
      openingDate: `${PERIOD_ID}-09-01`,
    })
    .expect(201);

  await agent.post("/api/guardians").send({
    id: "V-51000001",
    firstName: "Maria",
    lastName: "Alonso",
    legalRole: "Madre",
  }).expect(201);

  await agent
    .post(`/api/periods/${PERIOD_ID}/load`)
    .send({
      students: [
        ...previewStudents,
        {
          id: students.ana,
          firstName: "Ana",
          lastName: "Alonso",
          birthDate: "2098-01-01",
          birthPlace: "Caracas",
          _class: { id: "A", year: 1 },
          assignedGuardians: [{ id: "V-51000001" }],
        },
        {
          id: students.bruno,
          firstName: "Bruno",
          lastName: "Benitez",
          birthDate: "2098-02-01",
          birthPlace: "Caracas",
          _class: { id: "B", year: 1 },
        },
        {
          id: students.carla,
          firstName: "Carla",
          lastName: "Castro",
          birthDate: "2098-03-01",
          birthPlace: "Caracas",
          _class: { id: "A", year: 2 },
          pendingSubjects: [1],
        },
      ],
      subjects: { 1: [1], 2: [3] },
    })
    .expect(200, { loaded: true });

  await agent
    .post("/api/grades/load")
    .send({
      periodId: PERIOD_ID,
      grades: [
        { id: students.ana, subjects: { 1: [[18, 16]] } },
        { id: students.bruno, subjects: { 1: [[8, 6]] } },
        { id: students.carla, yearId: 1, subjects: { 1: [[19], [19], [19]] } },
      ],
    })
    .expect(200, { loaded: 3, skipped: 0 });
});

describe("Report Endpoint", () => {
  test("returns report option data", async () => {
    const all = await agent.get(ROOT).expect(200);
    expect(all.body.reportTypes).toEqual([]);

    const res = await agent.get(ROOT).query({ periodId: PERIOD_ID }).expect(200);

    expect(res.body.reportTypes).toEqual([
      expect.objectContaining({
        value: "grades",
        name: "Boletin",
        options: expect.any(Array),
      }),
    ]);
    expect(res.body).toMatchObject({
      fields: {
        q: { label: "Buscar estudiante", type: "text" },
        year: { type: "select" },
        class: { type: "select" },
        status: { type: "select" },
      },
      years: expect.any(Array),
      classesByYear: expect.any(Object),
      statuses: expect.any(Array),
    });
  });

  test("generates a Word grades report for multiple student ids", async () => {
    const res = await agent
      .get(`${ROOT}/grades`)
      .query({
        periodId: PERIOD_ID,
        q: `${students.ana},${students.bruno},${students.carla}`,
        terms: "all",
      })
      .buffer(true)
      .parse(parseBinary)
      .expect(200)
      .expect("Content-Type", WORD_MIME);

    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    const archive = await JSZip.loadAsync(res.body);
    const xml = await archive.file("word/document.xml").async("string");
    for (const id of Object.values(students)) expect(xml).toContain(id);
  });

  test("returns the total number of matching report batches in the response header", async () => {
    await agent.get(`${ROOT}/grades`)
      .query({ periodId: PERIOD_ID, year: 1, class: "A OR B", limit: 1, page: 2 })
      .expect(200)
      .expect("X-Total-Pages", "2");
  });

  test.each([
    [1, 50],
    [2, 50],
    [2, 7],
    [2, 3],
  ])("previews the first rows of report page %i with a limit of %i", async (page, limit) => {
    async function getReport(preview) {
      const res = await agent.get(`${ROOT}/grades`)
        .query({ periodId: PERIOD_ID, year: 1, class: "C", terms: "1", page, limit, preview })
        .buffer(true).parse(parseBinary).expect(200);
      const archive = await JSZip.loadAsync(res.body);
      const xml = await archive.file("word/document.xml").async("string");
      return { ids: xml.match(/V-120\d{5}/g) ?? [], pages: res.headers["x-total-pages"] };
    }

    const complete = await getReport(false);
    const preview = await getReport(true);
    const offset = (page - 1) * limit;
    expect(complete.ids).toEqual(previewStudents.slice(offset, offset + limit).map(({ id }) => id));
    expect(preview.ids).toEqual(complete.ids.slice(0, 5));
    expect(preview.pages).toBe(complete.pages);
    expect(complete.pages).toBe(String(Math.ceil(previewStudents.length / limit)));
  }, 30000);

  test("combines comma-separated q with student filters for downloads and previews", async () => {
    for (const preview of ["false", "true"]) {
      const res = await agent
        .get(`${ROOT}/grades`)
        .query({
          periodId: PERIOD_ID,
          q: ` ${students.ana}, ${students.bruno},${students.carla} `,
          firstName: "ana",
          lastName: "alonso",
          birthDate: "2098-01",
          birthPlace: "caracas",
          guardianQ: "maria alonso",
          year: 1,
          class: "A",
          status: "pending",
          terms: "2",
          preview,
        })
        .buffer(true)
        .parse(parseBinary)
        .expect(200);
      const archive = await JSZip.loadAsync(res.body);
      const xml = await archive.file("word/document.xml").async("string");
      expect(xml).toContain(students.ana);
      expect(xml).not.toContain(students.bruno);
      expect(xml).not.toContain(students.carla);
      expect(xml).toContain("2DO LAPSO");
    }
  });
  test("includes floating grades when filters select only the regular enrollment", async () => {
    for (const preview of ["false", "true"]) {
      const res = await agent.get(`${ROOT}/grades`).query({
        periodId: PERIOD_ID, q: students.carla, year: 2, class: "A",
        status: "pending", terms: "all", preview,
      }).buffer(true).parse(parseBinary).expect(200);
      const archive = await JSZip.loadAsync(res.body);
      const xml = await archive.file("word/document.xml").async("string");
      expect(xml).toContain("Castellano");
      expect(xml).toContain(">19</w:t>");
      expect(xml.split(students.carla)).toHaveLength(2);
      expect(xml).not.toContain(students.ana);
      expect(xml).not.toContain(students.bruno);
    }
  });

});
