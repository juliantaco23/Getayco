import { parse } from '../../lib/validation.js';
import { listOfficesQuerySchema } from './office.schemas.js';
import * as officeService from './office.service.js';

export async function list(request, response) {
  const query = parse(listOfficesQuerySchema, request.query);
  const offices = await officeService.listOffices(query);
  response.status(200).json({ offices });
}
