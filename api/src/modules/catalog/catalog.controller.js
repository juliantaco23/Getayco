import { parse, parseId } from '../../lib/validation.js';
import {
  createCatalogItemSchema,
  listCatalogItemsQuerySchema,
  searchCatalogItemsQuerySchema,
  updateCatalogItemSchema,
} from './catalog.schemas.js';
import * as catalogService from './catalog.service.js';

export async function list(request, response) {
  const query = parse(listCatalogItemsQuerySchema, request.query);
  const result = await catalogService.listCatalogItems(query);
  response.status(200).json(result);
}

export async function search(request, response) {
  const query = parse(searchCatalogItemsQuerySchema, request.query);
  const result = await catalogService.searchCatalogItems(query);
  response.status(200).json(result);
}

export async function create(request, response) {
  const input = parse(createCatalogItemSchema, request.body);
  const item = await catalogService.createCatalogItem(input);
  response.status(201).json({ item });
}

export async function update(request, response) {
  const id = parseId(request.params.id);
  const input = parse(updateCatalogItemSchema, request.body);
  const item = await catalogService.updateCatalogItem({ targetId: id, changes: input });
  response.status(200).json({ item });
}
