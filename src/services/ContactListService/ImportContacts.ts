import { head } from "lodash";
import XLSX from "xlsx";
import { has } from "lodash";
import { Op } from "sequelize";
import ContactListItem from "../../models/ContactListItem";
import CheckContactNumber from "../WbotServices/CheckNumber";
import { logger } from "../../utils/logger";
import { normalizarNumeroBr } from "../../helpers/numeroBr";

export interface ImportContactsResultado {
  total: number;
  inseridos: number;
  itens: ContactListItem[];
  pulados: {
    duplicados: number;
    dddInvalido: number;
    numeroInvalido: number;
    semWhatsapp: number;
  };
}

export async function ImportContacts(
  contactListId: number,
  companyId: number,
  file: Express.Multer.File | undefined
): Promise<ImportContactsResultado> {
  const workbook = XLSX.readFile(file?.path as string);
  const worksheet = head(Object.values(workbook.Sheets)) as any;
  const rows: any[] = XLSX.utils.sheet_to_json(worksheet, { header: 0 });
  const contacts = rows.map(row => {
    let name = "";
    let number = "";
    let email = "";

    if (has(row, "nome") || has(row, "Nome")) {
      name = row["nome"] || row["Nome"];
    }

    if (
      has(row, "numero") ||
      has(row, "número") ||
      has(row, "Numero") ||
      has(row, "Número")
    ) {
      number = row["numero"] || row["número"] || row["Numero"] || row["Número"];
      number = `${number}`.replace(/\D/g, "");
    }

    if (
      has(row, "email") ||
      has(row, "e-mail") ||
      has(row, "Email") ||
      has(row, "E-mail")
    ) {
      email = row["email"] || row["e-mail"] || row["Email"] || row["E-mail"];
    }

    return { name, number, email, contactListId, companyId };
  });

  // Só linhas que trouxeram algum número entram na conta; linhas em branco são
  // ignoradas (não contam como inválidas).
  const comNumero = contacts.filter(contact => `${contact.number}`.length > 0);

  const itens: ContactListItem[] = [];
  const pulados = {
    duplicados: 0,
    dddInvalido: 0,
    numeroInvalido: 0,
    semWhatsapp: 0
  };
  // Dedup dentro do próprio arquivo: mesmo celular com e sem o 9 colapsa numa
  // linha só, já que ambos normalizam para o mesmo número canônico.
  const vistosNoLote = new Set<string>();

  for (const contact of comNumero) {
    const resultado = normalizarNumeroBr(contact.number);

    if (!resultado.ok) {
      if (resultado.motivo === "DDD_INVALIDO") {
        pulados.dddInvalido += 1;
      } else {
        pulados.numeroInvalido += 1;
      }
      continue;
    }

    if (vistosNoLote.has(resultado.numero)) {
      pulados.duplicados += 1;
      continue;
    }
    vistosNoLote.add(resultado.numero);

    // Dedup no banco: casa qualquer variante (com/sem 9) já gravada na lista.
    const existente = await ContactListItem.findOne({
      where: {
        number: { [Op.in]: resultado.variantes },
        contactListId,
        companyId
      }
    });

    if (existente) {
      pulados.duplicados += 1;
      continue;
    }

    const [newContact, created] = await ContactListItem.findOrCreate({
      where: {
        number: resultado.numero,
        contactListId,
        companyId
      },
      defaults: { ...contact, number: resultado.numero }
    });

    if (created) {
      itens.push(newContact);
    } else {
      pulados.duplicados += 1;
    }
  }

  let inseridos = 0;

  for (const newContact of itens) {
    try {
      const response = await CheckContactNumber(newContact.number, companyId);
      newContact.isWhatsappValid = response.exists;
      const number = response.jid.replace(/\D/g, "");
      newContact.number = number;
      await newContact.save();
      inseridos += 1;
    } catch (e) {
      newContact.isWhatsappValid = false;
      await newContact.save();
      pulados.semWhatsapp += 1;
      logger.error(`Número de contato inválido: ${newContact.number}`);
    }
  }

  return {
    total: comNumero.length,
    inseridos,
    itens,
    pulados
  };
}
