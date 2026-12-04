import {
  campaignStart,
  dispatchDelay,
  notReadyRetry,
  NOT_READY_MAX_RETRIES,
  NOT_READY_RETRY_DELAY,
  JOB_TIMEOUT,
  SHIPPING_FAIL
} from "../campaignJobs";
import { sendTimes } from "../campaignSchedule";

const now = new Date("2026-11-30T11:00:00.000Z").getTime(); // 08:00 BRT

describe("campaignJobs", () => {
  it("o envio sai no horário absoluto, mesmo com a preparação atrasada", () => {
    // Campanha 40: processada às 08:00, agendada para 09:00, contato preparado às 08:08.
    const sendAt = new Date("2026-11-30T12:00:10.000Z").getTime();
    const preparedAt = now + 8 * 60 * 1000;
    expect(preparedAt + dispatchDelay({ sendAt }, preparedAt)).toBe(sendAt);
  });

  it("jobs antigos, sem sendAt, mantêm o atraso relativo", () => {
    expect(dispatchDelay({ delay: 5000 }, now)).toBe(5000);
    expect(dispatchDelay({}, now)).toBe(0);
  });

  it("horário já passado envia na hora, sem atraso negativo", () => {
    expect(dispatchDelay({ sendAt: now - 1000 }, now)).toBe(0);
  });

  it("campanha reiniciada depois do horário começa agora, com os intervalos", () => {
    const start = campaignStart("2026-11-30T12:00:00.000Z", now + 3 * 3600 * 1000);
    expect(start.getTime()).toBe(now + 3 * 3600 * 1000);
    const times = sendTimes(start, 3, { messageInterval: 10, longerIntervalAfter: 0, greaterInterval: 0 });
    expect(times[1].getTime() - times[0].getTime()).toBe(10000);
  });

  it("campanha no futuro começa no horário agendado", () => {
    expect(campaignStart("2026-11-30T12:00:00.000Z", now).toISOString()).toBe("2026-11-30T12:00:00.000Z");
  });

  it("conexão fora: reagenda até o limite e depois desiste", () => {
    expect(notReadyRetry(undefined)).toBe(NOT_READY_RETRY_DELAY);
    expect(notReadyRetry(NOT_READY_MAX_RETRIES - 1)).toBe(NOT_READY_RETRY_DELAY);
    expect(notReadyRetry(NOT_READY_MAX_RETRIES)).toBeNull();
  });

  it("o tempo limite do disparo fica acima do timeout do gateway (130 s)", () => {
    expect(JOB_TIMEOUT.DispatchCampaign).toBeGreaterThan(130000);
  });

  it("o motivo de desistência por conexão fora cita o id da conexão", () => {
    expect(SHIPPING_FAIL.connectionDown(42)).toContain("42");
  });
});
