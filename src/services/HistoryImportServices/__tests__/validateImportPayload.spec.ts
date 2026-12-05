import validateImportPayload, {
  isEnvelopeError,
  isValidateSuccess,
  MAX_CONTACTS_PER_IMPORT
} from "../validateImportPayload";

const contact = (over: any = {}): any => ({
  number: "5511999999999",
  name: "Maria Silva",
  connection: { whatsappId: 12 },
  tags: ["lead-quente"],
  ...over
});

describe("validateImportPayload envelope", () => {
  it("accepts a well-formed v1 envelope", () => {
    const result = validateImportPayload({ schemaVersion: 1, contacts: [contact()] });
    expect(isValidateSuccess(result)).toBe(true);
    if (isValidateSuccess(result)) {
      expect(result.schemaVersion).toBe(1);
      expect(result.valid).toHaveLength(1);
      expect(result.errors).toHaveLength(0);
    }
  });

  it("rejects a wrong schemaVersion with status 400", () => {
    const result = validateImportPayload({ schemaVersion: 2, contacts: [contact()] } as any);
    expect(isEnvelopeError(result)).toBe(true);
    if (isEnvelopeError(result)) {
      expect(result.statusCode).toBe(400);
    }
  });

  it("rejects an empty or missing contacts array with status 400", () => {
    expect(isEnvelopeError(validateImportPayload({ schemaVersion: 1, contacts: [] }))).toBe(true);
    const missing = validateImportPayload({ schemaVersion: 1 } as any);
    expect(isEnvelopeError(missing)).toBe(true);
    if (isEnvelopeError(missing)) {
      expect(missing.statusCode).toBe(400);
    }
  });

  it("rejects a payload above the limit with status 422", () => {
    const contacts = Array.from({ length: MAX_CONTACTS_PER_IMPORT + 1 }, () => contact());
    const result = validateImportPayload({ schemaVersion: 1, contacts });
    expect(isEnvelopeError(result)).toBe(true);
    if (isEnvelopeError(result)) {
      expect(result.statusCode).toBe(422);
    }
  });
});

describe("validateImportPayload line shape", () => {
  it("flags a contact without connection as a line error, not an envelope error", () => {
    const result = validateImportPayload({
      schemaVersion: 1,
      contacts: [contact({ connection: undefined })]
    });
    expect(isValidateSuccess(result)).toBe(true);
    if (isValidateSuccess(result)) {
      expect(result.valid).toHaveLength(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toMatchObject({ index: 0 });
      expect(result.errors[0].reason).toContain("CONNECTION");
    }
  });

  it("flags a contact without number as a line error", () => {
    const result = validateImportPayload({
      schemaVersion: 1,
      contacts: [contact({ number: undefined })]
    });
    expect(isValidateSuccess(result)).toBe(true);
    if (isValidateSuccess(result)) {
      expect(result.valid).toHaveLength(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].reason).toContain("NUMBER");
    }
  });

  it("keeps the good rows and reports the bad ones", () => {
    const result = validateImportPayload({
      schemaVersion: 1,
      contacts: [contact(), contact({ number: undefined }), contact()]
    });
    expect(isValidateSuccess(result)).toBe(true);
    if (isValidateSuccess(result)) {
      expect(result.valid).toHaveLength(2);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].index).toBe(1);
    }
  });
});
