// Pure validation for the canonical history-import contract (v1).
// No Sequelize / wbot here: envelope + per-line shape only. Envelope
// problems make the whole request fail (`ok: false` + HTTP status);
// per-line problems are collected and reported, never thrown, so a bad
// row does not drop the batch.

export const HISTORY_IMPORT_SCHEMA_VERSION = 1;
export const MAX_CONTACTS_PER_IMPORT = 2000;

export interface ImportConnectionRef {
  whatsappId?: number;
  name?: string;
}

export interface ImportContactInput {
  number?: string;
  name?: string;
  email?: string;
  connection?: ImportConnectionRef;
  tags?: string[];
}

export interface ImportPayload {
  schemaVersion?: number;
  contacts?: ImportContactInput[];
}

export interface LineError {
  index: number;
  number: string;
  reason: string;
}

export interface ValidatedContact {
  index: number;
  input: ImportContactInput;
}

export interface EnvelopeError {
  ok: false;
  statusCode: number;
  reason: string;
}

export interface ValidateSuccess {
  ok: true;
  schemaVersion: number;
  valid: ValidatedContact[];
  errors: LineError[];
}

export type ValidateResult = ValidateSuccess | EnvelopeError;

// strictNullChecks is off in this project, so `if (!r.ok)` does not narrow a
// discriminated union; these type-guards do the narrowing explicitly.
export const isEnvelopeError = (r: ValidateResult): r is EnvelopeError =>
  r.ok === false;

export const isValidateSuccess = (r: ValidateResult): r is ValidateSuccess =>
  r.ok === true;

const numberOf = (input: ImportContactInput): string => {
  const raw = input && input.number;
  return typeof raw === "string" ? raw : raw != null ? String(raw) : "";
};

const validateImportPayload = (payload: ImportPayload): ValidateResult => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      ok: false,
      statusCode: 400,
      reason: "ERR_INVALID_PAYLOAD: corpo da importação ausente ou inválido"
    };
  }

  if (payload.schemaVersion !== HISTORY_IMPORT_SCHEMA_VERSION) {
    return {
      ok: false,
      statusCode: 400,
      reason: `ERR_INVALID_SCHEMA_VERSION: schemaVersion deve ser ${HISTORY_IMPORT_SCHEMA_VERSION}`
    };
  }

  if (!Array.isArray(payload.contacts) || payload.contacts.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      reason: "ERR_NO_CONTACTS: contacts deve ser um array não vazio"
    };
  }

  if (payload.contacts.length > MAX_CONTACTS_PER_IMPORT) {
    return {
      ok: false,
      statusCode: 422,
      reason: `ERR_IMPORT_TOO_LARGE: máximo de ${MAX_CONTACTS_PER_IMPORT} contatos por importação`
    };
  }

  const valid: ValidatedContact[] = [];
  const errors: LineError[] = [];

  payload.contacts.forEach((input, index) => {
    const number = numberOf(input);

    if (!input || typeof input !== "object" || Array.isArray(input)) {
      errors.push({ index, number: "", reason: "ERR_INVALID_CONTACT: linha inválida" });
      return;
    }

    if (!input.connection || typeof input.connection !== "object") {
      errors.push({ index, number, reason: "ERR_CONNECTION_REQUIRED: connection ausente" });
      return;
    }

    if (!number) {
      errors.push({ index, number, reason: "ERR_NUMBER_REQUIRED: number ausente" });
      return;
    }

    valid.push({ index, input });
  });

  return {
    ok: true,
    schemaVersion: payload.schemaVersion,
    valid,
    errors
  };
};

export default validateImportPayload;
