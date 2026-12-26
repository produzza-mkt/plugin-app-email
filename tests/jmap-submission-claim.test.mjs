import assert from "node:assert/strict";
import test from "node:test";
import { loadApp, sharedMailboxSeed } from "../../../tests/helpers/real-db.mjs";

const { app, newDatabase } = await loadApp("jmap-submission-claim", `
	export { processRequest } from "./packages/plugin-app-email/src/jmap/processor.ts";
`, {
	mocks: {
		"@mailflare/plugin-sdk/host/lib/email/send": `export async function sendEmail(env, input) {
			env.sends.push(input);
			await new Promise((resolve) => setTimeout(resolve, 20));
			if (env.sendError) throw env.sendError;
			return { messageId: "sent-" + env.sends.length };
		}`,
	},
});

async function fixture(t) {
	const { env, db, sqlite } = await newDatabase(t, `${sharedMailboxSeed("read_only")}
		INSERT INTO messages (id, user_id, mailbox_id, direction, from_addr, to_addr, subject, text_body, status, created_at)
			VALUES ('draft-1', 'delegate', 'mb-delegate', 'outbound', 'delegate@example.com', 'to@example.net', 'Oi', 'Texto', 'draft', 1);`);
	env.sends = [];
	env.BUCKET = { get: async () => null, delete: async () => undefined, list: async () => ({ objects: [], truncated: false }) };
	const submit = async () => {
		const ctx = {
			env, db, accountId: "delegate", origin: "http://localhost", createdIds: {},
			auth: { userId: "delegate", user: { id: "delegate", email: "delegate@example.com", role: "user" }, scopes: ["jmap"], mailboxIds: null },
		};
		const response = await app.processRequest(ctx, {
			using: ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:submission"],
			methodCalls: [["EmailSubmission/set", { create: { s: { emailId: "draft-1", identityId: "mb-delegate~delegate@example.com" } } }, "c"]],
		});
		return response.methodResponses[0][1];
	};
	return { env, sqlite, submit };
}

test("two submissions of the same draft at once send it one time", async (t) => {
	const { env, submit } = await fixture(t);
	const results = await Promise.all([submit(), submit()]);
	assert.equal(env.sends.length, 1);
	assert.equal(results.filter((result) => result.created?.s).length, 1, JSON.stringify(results));
	assert.equal(results.filter((result) => result.notCreated?.s).length, 1);
});

test("a refused send gives the draft back, so it can be sent again", async (t) => {
	const { env, submit } = await fixture(t);
	env.sendError = new Error("SMTP DATA failed: 550 refused");
	assert.ok((await submit()).notCreated.s);
	env.sendError = null;
	assert.ok((await submit()).created.s);
	assert.equal(env.sends.length, 2);
});

test("after a timeout the draft is held, because the message may already be out", async (t) => {
	const { env, sqlite, submit } = await fixture(t);
	env.sendError = new Error("Provider timed out");
	assert.ok((await submit()).notCreated.s);
	env.sendError = null;
	assert.ok((await submit()).notCreated.s);
	assert.equal(env.sends.length, 1);
	sqlite.prepare("UPDATE message_action_undo_claims SET expires_at = 1").run();
	assert.ok((await submit()).created.s, "the claim expires");
});
