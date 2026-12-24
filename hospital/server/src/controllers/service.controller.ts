import type { FilterQuery } from "mongoose";
import { SERVICE_GROUPS, TAX_RATES, type TaxRate } from "../config/lists";
import Service, { type IService } from "../models/service.model";
import { fail, handle, list, objectId, ok, oneOf, page, paise, rx, text } from "../utils/http";
import { isDuplicate, required, type Body } from "../utils/input";
import { logActivity } from "../utils/log";

const view = ({ _id, name, code, group, pricePaise, taxRate, active }: IService) => ({ _id, name, code, group, pricePaise, taxRate, active });

function readService(body: Body): Partial<IService> {
  const service: Partial<IService> = {};
  if ("name" in body) service.name = required(body.name, "Enter the service name", 120);
  if ("code" in body) service.code = required(body.code, "Enter a code", 20).toUpperCase();
  if ("group" in body) service.group = oneOf(body.group, SERVICE_GROUPS, "Group");
  if ("pricePaise" in body) service.pricePaise = paise(body.pricePaise, "Price");
  if ("taxRate" in body) {
    const rate = Number(text(body.taxRate) || NaN);
    if (!TAX_RATES.includes(rate as TaxRate)) fail(400, "Tax rate is not valid");
    service.taxRate = rate as TaxRate;
  }
  if (typeof body.active === "boolean") service.active = body.active;
  return service;
}

function saveError(err: unknown): never {
  if (isDuplicate(err)) fail(409, "This service code is already used.");
  throw err;
}

export const listServices = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter: FilterQuery<IService> = { org: req.orgId };
  if (req.query.active === "true" || req.query.active === "false") filter.active = req.query.active === "true";
  if (req.query.group) filter.group = oneOf(req.query.group, SERVICE_GROUPS, "Group");
  if (req.query.q) filter.$or = [{ name: rx(req.query.q) }, { code: rx(req.query.q) }];
  const [rows, total] = await Promise.all([Service.find(filter).sort({ name: 1, _id: 1 }).skip(skip).limit(limit).lean(), Service.countDocuments(filter)]);
  list(res, rows.map(view), total, req);
});

export const createService = handle(async (req, res) => {
  const { name, code, group, pricePaise } = req.body;
  const service = await Service.create({ ...readService({ ...req.body, name, code, group, pricePaise }), org: req.orgId }).catch(saveError);
  await logActivity(req, { action: "create", entity: "service", entityId: service._id, summary: `Added the service ${service.code}`, after: view(service) });
  ok(res, view(service), 201);
});

export const updateService = handle(async (req, res) => {
  const service = (await Service.findOne({ _id: objectId(req.params.id), org: req.orgId })) ?? fail(404, "This record was not found.");
  const before = view(service);
  service.set(readService(req.body));
  await service.save().catch(saveError);
  await logActivity(req, { action: "update", entity: "service", entityId: service._id, summary: `Updated the service ${service.code}`, before, after: view(service) });
  ok(res, view(service));
});
