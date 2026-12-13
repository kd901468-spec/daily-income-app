import assert from "node:assert/strict";
import test from "node:test";

process.env.MYSQL_DATABASE ||= "test";
process.env.VERCEL = "1";

const { handleApiRequest } = await import("../local-api/server.js");

function createResponse() {
  return {
    status: null,
    headers: null,
    body: "",
    writeHead(status, headers) {
      this.status = status;
      this.headers = headers;
    },
    end(body = "") {
      this.body = body;
    },
    setHeader(name, value) {
      this.headers = { ...this.headers, [name]: value };
    }
  };
}

test("Vercel API rejects requests from a different origin", async () => {
  const res = createResponse();

  await handleApiRequest({
    url: "/api/ledger",
    method: "GET",
    headers: {
      host: "daily-income.vercel.app",
      origin: "https://attacker.example"
    }
  }, res);

  assert.equal(res.status, 403);
  assert.equal(JSON.parse(res.body).error, "A same-origin request is required.");
});

test("Vercel API accepts its HTTPS origin and handles API paths", async () => {
  const res = createResponse();

  await handleApiRequest({
    url: "/api/not-found",
    method: "GET",
    headers: {
      host: "daily-income.vercel.app",
      origin: "https://daily-income.vercel.app"
    }
  }, res);

  assert.equal(res.status, 404);
  assert.equal(JSON.parse(res.body).error, "API route not found.");
});

test("Vercel API accepts a platform-parsed JSON request body", async () => {
  const res = createResponse();

  await handleApiRequest({
    url: "/api/ledger",
    method: "POST",
    headers: {
      host: "daily-income.vercel.app",
      origin: "https://daily-income.vercel.app"
    },
    body: { action: "unsupported" }
  }, res);

  assert.equal(res.status, 400);
  assert.equal(JSON.parse(res.body).error, "Unknown ledger action.");
});
