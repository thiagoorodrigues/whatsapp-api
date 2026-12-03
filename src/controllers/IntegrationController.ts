import { Request, Response } from "express";
import * as Service from "../services/IntegrationServices/CompanyIntegrationService";
import * as PlamevRede from "../services/IntegrationServices/PlamevRedeService";

// Cada atendente usa o próprio token.
const dono = (req: Request): Service.Dono => ({ companyId: req.user.companyId, userId: Number(req.user.id) });

export const catalog = async (_req: Request, res: Response): Promise<Response> =>
  res.json(Service.listCatalog());

export const index = async (req: Request, res: Response): Promise<Response> =>
  res.json(await Service.listForUser(dono(req)));

export const update = async (req: Request, res: Response): Promise<Response> =>
  res.json(await Service.connect(dono(req), req.params.provider, req.body?.token));

export const test = async (req: Request, res: Response): Promise<Response> =>
  res.json(await Service.testSaved(dono(req), req.params.provider));

export const remove = async (req: Request, res: Response): Promise<Response> => {
  await Service.disconnect(dono(req), req.params.provider);
  return res.status(204).send();
};

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

export const plamevEstados = async (req: Request, res: Response): Promise<Response> =>
  res.json(await PlamevRede.estados(dono(req)));

export const plamevCidades = async (req: Request, res: Response): Promise<Response> =>
  res.json(await PlamevRede.cidades(dono(req), str(req.query.estadoId) || ""));

export const plamevBairros = async (req: Request, res: Response): Promise<Response> =>
  res.json(await PlamevRede.bairros(dono(req), str(req.query.cidadeId) || ""));

export const plamevCep = async (req: Request, res: Response): Promise<Response> =>
  res.json(await PlamevRede.cep(dono(req), str(req.query.cep) || ""));

export const plamevImagem = async (req: Request, res: Response): Promise<Response> => {
  const png = await PlamevRede.imagem(dono(req), req.body || {});
  return res.type("png").send(png);
};

export const plamevPlanos = async (req: Request, res: Response): Promise<Response> =>
  res.json(await PlamevRede.planos(dono(req), str(req.query.estadoId) || ""));

export const plamevPlanoImagem = async (req: Request, res: Response): Promise<Response> => {
  const png = await PlamevRede.imagemPlano(dono(req), req.body || {});
  return res.type("png").send(png);
};

export const plamevRacas = async (req: Request, res: Response): Promise<Response> =>
  res.json(await PlamevRede.racas(dono(req), str(req.query.especie) || ""));

export const plamevCampanhas = async (req: Request, res: Response): Promise<Response> =>
  res.json(await PlamevRede.campanhas(dono(req), { tipoId: str(req.query.tipoId) || "", estadoId: str(req.query.estadoId) || "" }));

export const plamevTabelas = async (req: Request, res: Response): Promise<Response> =>
  res.json(await PlamevRede.tabelas(dono(req), str(req.query.campanhaId) || ""));

export const plamevSimular = async (req: Request, res: Response): Promise<Response> =>
  res.json(await PlamevRede.simular(dono(req), req.body || {}));

export const plamevCotacaoImagem = async (req: Request, res: Response): Promise<Response> => {
  const png = await PlamevRede.imagemCotacao(dono(req), req.body || {});
  return res.type("png").send(png);
};

export const plamevCredenciados = async (req: Request, res: Response): Promise<Response> =>
  res.json(
    await PlamevRede.credenciados(dono(req), {
      estadoId: str(req.query.estadoId),
      cidadeId: str(req.query.cidadeId),
      cep: str(req.query.cep),
      bairro: str(req.query.bairro)
    })
  );

export const plamevProximidade = async (req: Request, res: Response): Promise<Response> => {
  const numero = (v: unknown) => (str(v) ? Number(str(v)) : undefined);
  return res.json(
    await PlamevRede.proximidade(dono(req), {
      endereco: str(req.query.endereco),
      lat: numero(req.query.lat),
      lng: numero(req.query.lng),
      raio: numero(req.query.raio)
    })
  );
};

export const plamevLocais = async (req: Request, res: Response): Promise<Response> =>
  res.json(PlamevRede.sugestoesDeLocal(str(req.query.q) || ""));
