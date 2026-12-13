import mysql from "mysql2/promise";

if (!process.env.MYSQL_DATABASE) {
  throw new Error("MYSQL_DATABASE is missing. Load MySQL settings from .env.local.");
}

const databaseHost = process.env.MYSQL_HOST || "127.0.0.1";

const isLocalDatabase = [
  "localhost",
  "127.0.0.1",
  "::1"
].includes(databaseHost);

const database = mysql.createPool({
  host: databaseHost,
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD || "",
  database: process.env.MYSQL_DATABASE,

  // Enable TLS for cloud database connections.
  ssl: isLocalDatabase
    ? undefined
    : {
        minVersion: "TLSv1.2"
      },

  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true
});

const port = Number(process.env.API_PORT || 5174);
const maximumBodyBytes = 1024 * 1024;
const trustedOrigins = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173"
]);
const maximumAmount = 999999999999.99;
const idPattern = /^[A-Za-z0-9._:-]{1,100}$/;

function isLoopback(req) {
  const address = req.socket.remoteAddress || "";
  return (
    address === "127.0.0.1" ||
    address === "::1" ||
    address === "::ffff:127.0.0.1"
  );
}

function isTrustedOrigin(req) {
  const origin = req.headers.origin;
  return !origin || trustedOrigins.has(origin);
}

function isTrustedVercelOrigin(req) {
  const origin = req.headers.origin;
  const host = req.headers.host;

  if (!origin) return true;
  if (!host) return false;

  try {
    return new URL(origin).origin === new URL(`https://${host}`).origin;
  } catch {
    return false;
  }
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function validAmount(value, allowZero = false) {
  const amount = Number(value);

  return (
    Number.isFinite(amount) &&
    amount <= maximumAmount &&
    (allowZero ? amount >= 0 : amount > 0)
  );
}

function validId(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) && value > 0;
  }

  return (
    typeof value === "string" &&
    (idPattern.test(value) || /^\d+$/.test(value))
  );
}

function validIncome(item) {
  return (
    item &&
    validDate(item.date) &&
    validAmount(item.amount) &&
    typeof (item.note || "") === "string" &&
    String(item.note || "").length <= 255
  );
}

function validExpense(item) {
  return (
    item &&
    validDate(item.date) &&
    validAmount(item.amount) &&
    typeof item.title === "string" &&
    item.title.trim().length > 0 &&
    item.title.length <= 255 &&
    typeof (item.category || "Other") === "string" &&
    String(item.category || "Other").length <= 100
  );
}

function validPayment(item) {
  return (
    item &&
    validDate(item.date) &&
    validAmount(item.amount) &&
    typeof (item.method || "") === "string" &&
    String(item.method || "").length <= 100 &&
    typeof (item.reference || "") === "string" &&
    String(item.reference || "").length <= 255 &&
    typeof (item.note || "") === "string" &&
    String(item.note || "").length <= 255
  );
}

async function readLedger() {
  const [incomeRows] = await database.execute(
    "SELECT id, DATE_FORMAT(income_date, '%Y-%m-%d') AS date, expected_amount AS amount, notes AS note FROM daily_income ORDER BY income_date DESC, id DESC"
  );

  const [expenseRows] = await database.execute(
    "SELECT expense_id AS id, DATE_FORMAT(expense_date, '%Y-%m-%d') AS date, description AS title, category, amount FROM expenses ORDER BY expense_date DESC, expense_id DESC"
  );

  const [paymentRows] = await database.execute(
    "SELECT payment_id AS id, DATE_FORMAT(payment_date, '%Y-%m-%d') AS date, amount_received AS amount, payment_method AS method, reference, notes AS note FROM payments ORDER BY payment_date DESC, payment_id DESC"
  );

  const [allocationRows] = await database.execute(
    "SELECT allocation_id AS allocationId, payment_id AS paymentId, income_id AS incomeId, amount_allocated AS amount FROM payment_allocations ORDER BY allocation_id DESC"
  );

  const incomes = incomeRows.map((item) => ({
    id: item.id,
    date: item.date,
    amount: Number(item.amount),
    note: item.note || ""
  }));

  const expenses = expenseRows.map((item) => ({
    id: item.id,
    date: item.date,
    title: item.title || "",
    category: item.category || "Other",
    amount: Number(item.amount)
  }));

  const payments = paymentRows.map((item) => ({
    id: item.id,
    date: item.date,
    amount: Number(item.amount),
    method: item.method || "",
    reference: item.reference || "",
    note: item.note || ""
  }));

  const allocations = allocationRows.map((item) => ({
    allocationId: item.allocationId,
    paymentId: item.paymentId,
    incomeId: item.incomeId,
    amount: Number(item.amount)
  }));

  const totalExpected = incomes.reduce((sum, item) => sum + item.amount, 0);
  const totalReceived = payments.reduce((sum, item) => sum + item.amount, 0);
  const totalAllocated = allocations.reduce((sum, item) => sum + item.amount, 0);
  const totalExpenses = expenses.reduce((sum, item) => sum + item.amount, 0);

  return {
    incomes,
    expenses,
    payments,
    allocations,
    totals: {
      expected: totalExpected,
      received: totalReceived,
      allocated: totalAllocated,
      unallocated: Math.max(0, totalReceived - totalAllocated),
      outstanding: Math.max(0, totalExpected - totalAllocated),
      expenses: totalExpenses,
      receivedBalance: totalReceived - totalExpenses
    }
  };
}

async function readJsonBody(req) {
  if (req.method === "GET" || req.method === "HEAD") {
    return {};
  }

  if (req.body !== undefined) {
    const body = Buffer.isBuffer(req.body)
      ? req.body.toString("utf8")
      : typeof req.body === "string"
        ? req.body
        : JSON.stringify(req.body);

    if (Buffer.byteLength(body) > maximumBodyBytes) {
      throw new Error("Request body too large.");
    }

    return typeof req.body === "object" && !Buffer.isBuffer(req.body)
      ? req.body
      : JSON.parse(body);
  }

  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;

    if (size > maximumBodyBytes) {
      throw new Error("Request body too large.");
    }

    chunks.push(chunk);
  }

  if (!size) return {};

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff"
  });

  res.end(JSON.stringify(body));
}

async function handleLedgerAction(body) {
  switch (body.action) {
    case "income.add":
      if (!validIncome(body.entry)) {
        return {
          status: 400,
          body: { error: "Invalid income entry." }
        };
      }

      await database.execute(
        "INSERT INTO daily_income (income_date, expected_amount, notes) VALUES (?, ?, ?)",
        [
          body.entry.date,
          Number(body.entry.amount),
          String(body.entry.note || "")
        ]
      );
      break;

    case "income.update":
      if (
        !body.entry ||
        !validId(body.entry.id) ||
        !validIncome(body.entry)
      ) {
        return {
          status: 400,
          body: { error: "Invalid income entry." }
        };
      }

      await database.execute(
        "UPDATE daily_income SET income_date = ?, expected_amount = ?, notes = ? WHERE id = ?",
        [
          body.entry.date,
          Number(body.entry.amount),
          String(body.entry.note || ""),
          body.entry.id
        ]
      );
      break;

    case "income.delete":
      if (!validId(body.id)) {
        return {
          status: 400,
          body: { error: "Invalid income entry id." }
        };
      }

      await database.execute(
        "DELETE FROM payment_allocations WHERE income_id = ?",
        [body.id]
      );

      await database.execute(
        "DELETE FROM daily_income WHERE id = ?",
        [body.id]
      );
      break;

    case "expense.add":
      if (!validExpense(body.entry)) {
        return {
          status: 400,
          body: { error: "Invalid expense entry." }
        };
      }

      await database.execute(
        "INSERT INTO expenses (expense_date, category, amount, description) VALUES (?, ?, ?, ?)",
        [
          body.entry.date,
          String(body.entry.category || "Other"),
          Number(body.entry.amount),
          body.entry.title.trim()
        ]
      );
      break;

    case "expense.update":
      if (
        !body.entry ||
        !validId(body.entry.id) ||
        !validExpense(body.entry)
      ) {
        return {
          status: 400,
          body: { error: "Invalid expense entry." }
        };
      }

      await database.execute(
        "UPDATE expenses SET expense_date = ?, category = ?, amount = ?, description = ? WHERE expense_id = ?",
        [
          body.entry.date,
          String(body.entry.category || "Other"),
          Number(body.entry.amount),
          body.entry.title.trim(),
          body.entry.id
        ]
      );
      break;

    case "expense.delete":
      if (!validId(body.id)) {
        return {
          status: 400,
          body: { error: "Invalid expense id." }
        };
      }

      await database.execute(
        "DELETE FROM expenses WHERE expense_id = ?",
        [body.id]
      );
      break;

    case "payment.add": {
      if (!validPayment(body.payment)) {
        return {
          status: 400,
          body: { error: "Invalid payment." }
        };
      }

      const allocations = Array.isArray(body.allocations)
        ? body.allocations
        : [];

      if (allocations.length > 5000) {
        return {
          status: 400,
          body: { error: "Too many payment allocations." }
        };
      }

      if (
        !allocations.every(
          (item) =>
            item &&
            validId(item.incomeId) &&
            validAmount(item.amount, false)
        )
      ) {
        return {
          status: 400,
          body: { error: "Invalid payment allocation." }
        };
      }

      const allocationTotal = allocations.reduce(
        (sum, item) => sum + Number(item.amount),
        0
      );

      if (allocationTotal > Number(body.payment.amount) + 0.0001) {
        return {
          status: 400,
          body: {
            error: "Payment allocations cannot exceed the amount received."
          }
        };
      }

      const connection = await database.getConnection();

      try {
        await connection.beginTransaction();

        const [paymentResult] = await connection.execute(
          "INSERT INTO payments (payment_date, amount_received, payment_method, reference, notes) VALUES (?, ?, ?, ?, ?)",
          [
            body.payment.date,
            Number(body.payment.amount),
            String(body.payment.method || ""),
            String(body.payment.reference || ""),
            String(body.payment.note || "")
          ]
        );

        const paymentId = paymentResult.insertId;

        for (const allocation of allocations) {
          const [[income]] = await connection.execute(
            "SELECT expected_amount FROM daily_income WHERE id = ?",
            [allocation.incomeId]
          );

          if (!income) {
            throw new Error("Income record not found.");
          }

          const [[allocated]] = await connection.execute(
            "SELECT COALESCE(SUM(amount_allocated), 0) AS amount FROM payment_allocations WHERE income_id = ?",
            [allocation.incomeId]
          );

          const outstanding =
            Number(income.expected_amount) - Number(allocated.amount);

          const amount = Number(allocation.amount);

          if (amount > outstanding + 0.0001) {
            throw new Error(
              "Allocation exceeds the outstanding amount for one income date."
            );
          }

          await connection.execute(
            "INSERT INTO payment_allocations (payment_id, income_id, amount_allocated) VALUES (?, ?, ?)",
            [paymentId, allocation.incomeId, amount]
          );
        }

        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }

      break;
    }

    case "payment.delete":
      if (!validId(body.id)) {
        return {
          status: 400,
          body: { error: "Invalid payment id." }
        };
      }

      await database.execute(
        "DELETE FROM payment_allocations WHERE payment_id = ?",
        [body.id]
      );

      await database.execute(
        "DELETE FROM payments WHERE payment_id = ?",
        [body.id]
      );
      break;

    default:
      return {
        status: 400,
        body: { error: "Unknown ledger action." }
      };
  }

  return {
    status: 200,
    body: await readLedger()
  };
}

export async function handleApiRequest(req, res) {
  const requestUrl = new URL(
    req.url || "/",
    `http://${req.headers.host || "localhost"}`
  );

  const isAllowedRequest = process.env.VERCEL === "1"
    ? isTrustedVercelOrigin(req)
    : isLoopback(req) && isTrustedOrigin(req);

  if (!isAllowedRequest) {
    sendJson(res, 403, {
      error: process.env.VERCEL === "1"
        ? "A same-origin request is required."
        : "The personal ledger API only accepts requests from this computer."
    });
    return;
  }

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Cache-Control": "no-store"
    });
    res.end();
    return;
  }

  if (
    requestUrl.pathname === "/api/health" &&
    req.method === "GET"
  ) {
    try {
      await database.execute("SELECT 1");

      sendJson(res, 200, {
        connected: true
      });
    } catch (error) {
      console.error("MySQL health check failed:", error);
      sendJson(res, 503, {
        connected: false,
        error: "MySQL is not reachable. Check your connection settings."
      });
    }

    return;
  }

  if (requestUrl.pathname !== "/api/ledger") {
    sendJson(res, 404, {
      error: "API route not found."
    });
    return;
  }

  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");

    sendJson(res, 405, {
      error: "Method not allowed."
    });
    return;
  }

  if (req.method === "POST" && !req.headers.origin) {
    sendJson(res, 403, {
      error: "A same-origin request is required."
    });
    return;
  }

  try {
    const body = await readJsonBody(req);

    if (req.method === "GET") {
      sendJson(res, 200, await readLedger());
      return;
    }

    const result = await handleLedgerAction(
      body && typeof body === "object" ? body : {}
    );

    sendJson(res, result.status, result.body);
  } catch (error) {
    console.error("Ledger request failed:", error);
    sendJson(res, 500, {
      error: "MySQL could not read or update the personal ledger."
    });
  }
}