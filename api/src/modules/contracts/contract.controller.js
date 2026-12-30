import * as contractService from './contract.service.js';

export async function list(_request, response) {
  const contracts = await contractService.listContracts();
  response.status(200).json({ contracts });
}
