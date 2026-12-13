import { handleApiRequest } from "../local-api/server.js";

export default function health(req, res) {
  return handleApiRequest(req, res);
}
