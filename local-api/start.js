import { createServer } from "node:http";
import { handleApiRequest } from "./server.js";

const port = Number(process.env.API_PORT || 5174);

createServer(handleApiRequest).listen(port, "127.0.0.1", () => {
  console.log(
    `Personal MySQL API listening on http://127.0.0.1:${port}`
  );
});
