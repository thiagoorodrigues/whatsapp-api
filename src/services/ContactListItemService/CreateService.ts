import * as Yup from "yup";
import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import ContactListItem from "../../models/ContactListItem";
import { logger } from "../../utils/logger";
import CheckContactNumber from "../WbotServices/CheckNumber";
import { normalizarNumeroBr } from "../../helpers/numeroBr";

interface Data {
  name: string;
  number: string;
  contactListId: number;
  companyId: number;
  email?: string;
}

const CreateService = async (data: Data): Promise<ContactListItem> => {
  const { name } = data;

  const contactListItemSchema = Yup.object().shape({
    name: Yup.string()
      .min(3, "ERR_CONTACTLISTITEM_INVALID_NAME")
      .required("ERR_CONTACTLISTITEM_REQUIRED")
  });

  try {
    await contactListItemSchema.validate({ name });
  } catch (err: any) {
    throw new AppError(err.message);
  }

  const resultado = normalizarNumeroBr(data.number);
  if (!resultado.ok) {
    if (resultado.motivo === "DDD_INVALIDO") {
      throw new AppError("ERR_CONTACTLISTITEM_DDD_INVALIDO", 400);
    }
    throw new AppError("ERR_CONTACTLISTITEM_NUMERO_INVALIDO", 400);
  }

  // Dedup por qualquer variante (com/sem 9) já gravada na lista; mantém o
  // comportamento do findOrCreate original (devolve o existente, não duplica).
  const existente = await ContactListItem.findOne({
    where: {
      number: { [Op.in]: resultado.variantes },
      companyId: data.companyId,
      contactListId: data.contactListId
    }
  });

  const [record] = existente
    ? [existente]
    : await ContactListItem.findOrCreate({
        where: {
          number: resultado.numero,
          companyId: data.companyId,
          contactListId: data.contactListId
        },
        defaults: { ...data, number: resultado.numero }
      });

  try {
    const response = await CheckContactNumber(record.number, record.companyId);
    record.isWhatsappValid = response.exists;
    const number = response.jid.replace(/\D/g, "");
    record.number = number;
    await record.save();
  } catch (e) {
    logger.error(`Número de contato inválido: ${record.number}`);
  }

  return record;
};

export default CreateService;
