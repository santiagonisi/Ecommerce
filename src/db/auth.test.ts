import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { pool } from "./pool";
import { createAuth } from "../lib/auth-config";

const email = `auth-${randomUUID()}@example.test`;
const baseURL = "http://localhost:3000";
const sentEmails: string[] = [];
const auth = createAuth(
  pool,
  async (message) => {
    sentEmails.push(message.actionUrl);
  },
  { baseURL, secret: "test-only-secret-with-at-least-32-characters" },
);

after(async () => {
  try {
    await pool.query("DELETE FROM users WHERE email = $1", [email]);
  } finally {
    await pool.end();
  }
});

test("registration stores an unverified account and only verified users can sign in", async () => {
  const password = "a-long-test-password-2026";
  await auth.api.signUpEmail({
    body: {
      name: "Auth integration test",
      email,
      password,
    },
    headers: new Headers({ origin: baseURL }),
  });

  const userResult = await pool.query<{ id: string; email_verified: boolean }>(
    "SELECT id, email_verified FROM users WHERE email = $1",
    [email],
  );
  assert.equal(userResult.rowCount, 1);
  assert.equal(userResult.rows[0].email_verified, false);
  assert.equal(sentEmails.length, 1);
  assert.match(sentEmails[0], /\/verify-email/);

  await assert.rejects(
    auth.api.signInEmail({
      body: { email, password },
      headers: new Headers({ origin: baseURL }),
    }),
  );

  await pool.query(
    "UPDATE users SET email_verified = true WHERE id = $1",
    [userResult.rows[0].id],
  );

  const signInResult = await auth.api.signInEmail({
    body: { email, password },
    headers: new Headers({ origin: baseURL }),
  });
  assert.equal(signInResult.user.id, userResult.rows[0].id);
});
