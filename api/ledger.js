import { handleApiRequest } from "../local-api/server.js";

export default function ledger(req, res) {
  return handleApiRequest(req, res);
}
