import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
	entryPoints: [fileURLToPath(new URL("../src/system/components/messages/empty-folder-utils.ts", import.meta.url))],
	bundle: true,
	format: "esm",
	write: false,
});
const { emptyMailboxes, getEmptyFolderTargets } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const shown = [{ mailboxId: "a" }, { mailboxId: "b" }, { mailboxId: "c" }];
const accessible = [
	{ id: "a", permission: "full_access" },
	{ id: "b", permission: "read_only" },
	{ id: "c", permission: "full_access" },
	{ id: "hidden", permission: "full_access" },
];

test("a selected mailbox is the only target", () => {
	assert.deepEqual(getEmptyFolderTargets("a", shown, accessible), ["a"]);
});

test("the unified view targets the shown mailboxes the person manages, and no other", () => {
	assert.deepEqual(getEmptyFolderTargets(undefined, shown, accessible), ["a", "c"]);
});

test("one failure does not stop the others and is still reported", async () => {
	const emptied = [];
	await assert.rejects(emptyMailboxes(["a", "b", "c"], async (id) => {
		if (id === "b") throw new Error("boom");
		emptied.push(id);
	}), /boom/);
	assert.deepEqual(emptied, ["a", "c"]);
});

test("nothing to empty is an error, not silence", async () => {
	await assert.rejects(emptyMailboxes([], async () => {}));
});
