import AppError from "../../errors/AppError";
import Contact from "../../models/Contact";
import Tag from "../../models/Tag";
import Ticket from "../../models/Ticket";
import TicketTag from "../../models/TicketTag";
import Whatsapp from "../../models/Whatsapp";
import FindOrCreateTicketService from "../TicketServices/FindOrCreateTicketService";
import validateImportPayload, {
  ImportConnectionRef,
  ImportPayload,
  isEnvelopeError,
  LineError
} from "./validateImportPayload";

interface Request {
  payload: ImportPayload;
  companyId: number;
}

interface ImportSummary {
  contactsCreated: number;
  contactsUpdated: number;
  contactsSkipped: number;
  tagsCreated: number;
  ticketsCreated: number;
  ticketsReused: number;
  errors: LineError[];
}

interface ImportResult {
  schemaVersion: number;
  summary: ImportSummary;
}

const DEFAULT_TAG_COLOR = "#A4CCCC";

// Ingests the canonical history contract offline (no CheckContactNumber/wbot):
// contacts keyed by (number, companyId, whatsappId), tags by (name, companyId),
// and one closed history ticket per (contact, connection) to hang the tags on.
// Idempotent: re-importing the same payload creates nothing new.
const ImportHistoryService = async ({
  payload,
  companyId
}: Request): Promise<ImportResult> => {
  const validation = validateImportPayload(payload);

  if (isEnvelopeError(validation)) {
    throw new AppError(validation.reason, validation.statusCode);
  }

  const summary: ImportSummary = {
    contactsCreated: 0,
    contactsUpdated: 0,
    contactsSkipped: 0,
    tagsCreated: 0,
    ticketsCreated: 0,
    ticketsReused: 0,
    errors: [...validation.errors]
  };

  // Resolve each connection once per companyId; a connection from another
  // company (or a missing one) resolves to null and only fails its own rows.
  const connectionCache = new Map<string, Whatsapp | null>();

  const resolveConnection = async (
    ref: ImportConnectionRef
  ): Promise<Whatsapp | null> => {
    let key: string | null = null;
    let where: Record<string, unknown> | null = null;

    if (typeof ref.whatsappId === "number") {
      key = `id:${ref.whatsappId}`;
      where = { id: ref.whatsappId, companyId };
    } else if (ref.name) {
      key = `name:${ref.name}`;
      where = { name: ref.name, companyId };
    }

    if (!key || !where) {
      return null;
    }

    if (connectionCache.has(key)) {
      return connectionCache.get(key) ?? null;
    }

    const whatsapp = await Whatsapp.findOne({ where });
    connectionCache.set(key, whatsapp);
    return whatsapp;
  };

  for (const { index, input } of validation.valid) {
    const rawNumber = typeof input.number === "string" ? input.number.trim() : String(input.number ?? "");

    try {
      // (a) Groups are out of scope for PR1.
      if (rawNumber.includes("@g.us") || rawNumber.includes("@")) {
        summary.errors.push({
          index,
          number: rawNumber,
          reason: "ERR_GROUP_UNSUPPORTED: grupos não são suportados na importação"
        });
        continue;
      }

      const number = rawNumber.replace(/[^0-9]/g, "");
      if (!number) {
        summary.errors.push({
          index,
          number: rawNumber,
          reason: "ERR_INVALID_NUMBER: number inválido após normalização"
        });
        continue;
      }

      // Resolve the connection; its id is the composite-key discriminator.
      const connection = await resolveConnection(input.connection as ImportConnectionRef);
      if (!connection) {
        summary.errors.push({
          index,
          number,
          reason: "ERR_CONNECTION_NOT_FOUND: conexão inexistente ou de outra empresa"
        });
        continue;
      }

      const whatsappId = connection.id;
      const incomingName =
        typeof input.name === "string" && input.name.trim() ? input.name.trim() : "";
      const incomingEmail =
        typeof input.email === "string" && input.email.trim() ? input.email.trim() : "";

      // (b) Contact idempotency: (number, companyId, whatsappId).
      const [contact, contactCreated] = await Contact.findOrCreate({
        where: { number, companyId, whatsappId },
        defaults: {
          name: incomingName || number,
          number,
          email: incomingEmail,
          whatsappId,
          companyId
        } as any
      });

      if (contactCreated) {
        summary.contactsCreated += 1;
      } else {
        // Never overwrite existing data: fill name only when it is empty or
        // still the raw number, and email only when it is empty.
        const updates: Record<string, string> = {};

        if (
          incomingName &&
          incomingName !== number &&
          (!contact.name || contact.name === contact.number)
        ) {
          updates.name = incomingName;
        }

        if (incomingEmail && !contact.email) {
          updates.email = incomingEmail;
        }

        if (Object.keys(updates).length > 0) {
          await contact.update(updates);
          summary.contactsUpdated += 1;
        } else {
          summary.contactsSkipped += 1;
        }
      }

      // (c) Tags: findOrCreate by (name, companyId) only — color out of the
      // where clause, otherwise a recolored tag duplicates.
      const tagNames = Array.isArray(input.tags) ? input.tags : [];
      const tagIds: number[] = [];

      for (const rawTag of tagNames) {
        const name = typeof rawTag === "string" ? rawTag.trim() : String(rawTag ?? "").trim();
        if (!name) {
          continue;
        }

        const [tag, tagCreated] = await Tag.findOrCreate({
          where: { name, companyId },
          defaults: { name, companyId, color: DEFAULT_TAG_COLOR, kanban: 0 } as any
        });

        if (tagCreated) {
          summary.tagsCreated += 1;
        }

        tagIds.push(tag.id);
      }

      // (d) One closed history ticket per (contact, connection). We probe for
      // an existing one first so we can tell created from reused — the service
      // itself is idempotent on (contactId, companyId, whatsappId).
      const existingTicket = await Ticket.findOne({
        where: { contactId: contact.id, companyId, whatsappId }
      });

      const ticket = await FindOrCreateTicketService(
        contact,
        whatsappId,
        0,
        companyId,
        undefined,
        true,
        undefined,
        "closed"
      );

      if (existingTicket) {
        summary.ticketsReused += 1;
      } else {
        summary.ticketsCreated += 1;
      }

      // (e) Additive tag association — TicketTag has no unique index.
      for (const tagId of tagIds) {
        await TicketTag.findOrCreate({ where: { ticketId: ticket.id, tagId } });
      }
    } catch (err: any) {
      // A single bad row must not drop the batch: turn it into a line error.
      summary.errors.push({
        index,
        number: rawNumber,
        reason: `ERR_IMPORT_ROW: ${err?.message || String(err)}`
      });
    }
  }

  return {
    schemaVersion: validation.schemaVersion,
    summary
  };
};

export default ImportHistoryService;
