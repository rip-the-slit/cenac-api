const MAX_STUDENT_AGE = 13;
const MIN_STUDENT_AGE = 12;
const MAX_GUARDIAN_AGE = 130;
const MIN_GUARDIAN_AGE = 18;

function birthDateBoundsByYear(today) {
  const dateAtAge = (age) => {
    const year = today.getUTCFullYear() - age;
    const month = today.getUTCMonth();
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const day = Math.min(today.getUTCDate(), lastDay);
    return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
  };

  const min = {};
  const max = {};
  const validationMessages = {};
  for (let year = 0; year <= 5; year++) {
    const offset = year - 1;
    const minAge = MIN_STUDENT_AGE + (year && offset);
    const maxAge = MAX_STUDENT_AGE + (year ? offset : 5);
    min[year] = dateAtAge(maxAge);
    max[year] = dateAtAge(minAge);
    validationMessages[year] = {
      rangeOverflow: `Debe tener al menos ${minAge} años.`,
      rangeUnderflow: `Debe tener como máximo ${maxAge} años.`,
    };
  }
  return { min, max, validationMessages };
}

export function getStudentFields({ editor = false, allPeriods = false } = {}) {
  const { min, max, validationMessages } = birthDateBoundsByYear(new Date());

  const fields = {
    id: {
      label: "Cédula",
      type: "text",
      placeholder: "Ej: 30000001",
      pattern: {v: "[3-7][0-9]{7}", e:"[8-9][0-9]{7}", ve: "[1-9][0-9]{2}[0-9]{8}", ee: "[1-9][0-9]{2}[0-9]{8}"},
      validationMessages: { patternMismatch: "Documento inválido. Ej: V-30000001, E-80000001, VE-11410000001." },
    },
    firstName: {
      label: "Nombres",
      type: "text",
      placeholder: "Ej: Ana María",
      pattern: "[A-Za-zÁ-Źá-źÑñ']+( [A-Za-zÁ-Źá-źÑñ']+)*",
      validationMessages: { patternMismatch: "Nombres solo puede contener letras o espacios." },
    },
    lastName: {
      label: "Apellidos",
      type: "text",
      placeholder: "Ej: Pérez García",
      pattern: "[A-Za-zÁ-Źá-źÑñ']+( [A-Za-zÁ-Źá-źÑñ']+)*",
      validationMessages: { patternMismatch: "Apellidos solo puede contener letras o espacios." },
    },
    birthDate: {
      label: "Fecha de Nacimiento",
      type: editor ? "date" : "text",
      placeholder: "Ej: 2010-05-15",
      min: editor ? min : min[1],
      max: editor ? max : max[1],
      validationMessages: editor ? validationMessages : validationMessages[1],
    },
    birthPlace: {
      label: "Lugar de Nacimiento",
      type: "text",
      placeholder: "Ej: Venezuela, Ej: Guárico, Ej: Municipio Leonardo Infante",
    },
  };
  if (editor) {
    for (const field of Object.values(fields)) field.required = true;
    fields.firstName.maxLength = 50;
    fields.firstName.minLength = 2;
    fields.lastName.maxLength = 50;
    fields.lastName.minLength = 2;
    return fields;
  }
  return {
    ...fields,
    q: {
      label: "Buscar estudiante",
      type: "text",
      placeholder: "Ej: Ana Pérez o V-10000001",
    },
    guardianQ: {
      label: "Representante",
      type: "text",
      placeholder: "Ej: María Pérez",
    },
    year: { label: "Año", type: "select", placeholder: "Ej: 1er Año" },
    class: {
      label: allPeriods ? "Sección actual" : "Sección",
      type: "select",
      placeholder: "Ej: A",
    },
    status: {
      label: allPeriods ? "Estatus General" : "Estatus del Periodo",
      type: "select",
      placeholder: allPeriods ? "Ej: Activo" : "Ej: Pendiente",
    },
    assignedGuardians: {
      label: "Representantes Asignados",
      type: "text",
      placeholder: "Ej: María Pérez",
    },
  };
}

export function getGuardianFields({ editor = true } = {}) {
  const maxBirthDate = new Date();
  maxBirthDate.setMonth(maxBirthDate.getMonth() - 12 * MIN_GUARDIAN_AGE);
  const minBirthDate = new Date();
  minBirthDate.setMonth(minBirthDate.getMonth() - 12 * MAX_GUARDIAN_AGE);
  const fields = {
    id: {
      label: "Cédula",
      type: "text",
      required: true,
      placeholder: "Ej: V-10000001",
      pattern: {v: "^([1-9][0-9]{6}|[1-7][0-9]{7})$", e:"[8-9][0-9]{7}"},
      validationMessages: { patternMismatch: "Documento inválido. Ej: V-1000001 o E-80000001." },
    },
    firstName: {
      label: "Nombres",
      type: "text",
      pattern: "[A-Za-zÁ-Źá-źÑñ']+( [A-Za-zÁ-Źá-źÑñ']+)*",
      required: true,
      minLength: 2,
      maxLength: 50,
      placeholder: "Ej: María Elena",
      validationMessages: { patternMismatch: "Nombres solo puede contener letras o espacios." },
    },
    lastName: {
      label: "Apellidos",
      type: "text",
      pattern: "[A-Za-zÁ-Źá-źÑñ']+( [A-Za-zÁ-Źá-źÑñ']+)*",
      required: true,
      minLength: 2,
      maxLength: 50,
      placeholder: "Ej: Pérez García",
      validationMessages: { patternMismatch: "Apellidos solo puede contener letras o espacios." },
    },
    birthDate: {
      label: "Fecha de Nacimiento",
      type: "date",
      max: maxBirthDate.toISOString().slice(0, 10),
      placeholder: "Ej: 1985-03-20",
      validationMessages: { rangeOverflow: `Debe ser mayor de ${MIN_GUARDIAN_AGE} años.`, rangeUnderflow: "Verifique la fecha." },
    },
    legalRole: {
      label: "Rol Legal",
      type: "select",
      required: true,
      default: "Madre",
      placeholder: "Ej: Madre",
      options: [
        { value: "Madre", label: "Madre" },
        { value: "Padre", label: "Padre" },
        { value: "Representante Legal", label: "Representante Legal" },
      ],
    },
    phone: {
      label: "Teléfono",
      type: "tel",
      pattern: "[1-9][0-9]{6}",
      placeholder: "1234567",
      validationMessages: { patternMismatch: "Número de suscriptor debe contener siete dígitos y no empezar en 0." },
      maxLength: 7,
    },
    address: {
      label: "Dirección de Domicilio",
      type: "text",
      placeholder: "Ej: Av. Bolívar, casa 12, Caracas",
      pattern: "[w0-9,.:-°\\s]*",
      minLength: 4,
      maxLength: 80,
      validationMessages: { patternMismatch: "Dirección solo puede contener letras y signos de puntuación." },
    },
    assignedStudents: {
      label: "Estudiantes Asignados",
      type: "text",
      placeholder: "Ej: Ana Pérez",
    },
  };
  if (!editor) {
    for (const field of Object.values(fields)) {
      delete field.required;
      delete field.default;
    }
    fields.birthDate.type = "text";
  }
  return fields;
}
