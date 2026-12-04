import { InboundMessage } from "../../channels/inbound";
import Blocklist from "../../models/Blocklist";
import { matchesOptOut } from "../../helpers/optOutKeywords";

// A contact that replies exactly "SAIR" (or PARAR/CANCELAR) is blocked from
// every future campaign of the company. Global and automatic; does not touch
// the ticket/atendimento pipeline. Idempotent through findOrCreate on the
// unique (companyId, number).
export const verifyOptOut = async (inbound: InboundMessage): Promise<void> => {
  if (inbound.fromMe) return;
  if (!matchesOptOut(inbound.text)) return;

  const number = inbound.sender.jid.replace(/\D/g, "");
  const { companyId } = inbound;

  await Blocklist.findOrCreate({
    where: { companyId, number },
    defaults: { source: "opt-out" } as any
  });
};
