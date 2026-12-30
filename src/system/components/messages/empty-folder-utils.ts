type ShownMailbox = { mailboxId: string };
type AccessibleMailbox = { id: string; permission?: string };

/**
 * Mailboxes the "Empty" button acts on: the selected one, or in the unified view every mailbox on screen, except those
 * the person may not manage. The shown list comes from the message counts, which use the same scope as the list.
 */
export function getEmptyFolderTargets(
	selectedId: string | undefined,
	shown: readonly ShownMailbox[],
	accessible: readonly AccessibleMailbox[],
): string[] {
	if (selectedId) return [selectedId];
	const permissions = new Map(accessible.map((mailbox) => [mailbox.id, mailbox.permission]));
	return shown
		.map((mailbox) => mailbox.mailboxId)
		.filter((id) => (permissions.get(id) ?? "full_access") === "full_access");
}

/** Empties each mailbox in turn. One failure does not stop the others, but it is thrown at the end so the page can say so. */
export async function emptyMailboxes(ids: readonly string[], empty: (id: string) => Promise<unknown>): Promise<void> {
	if (ids.length === 0) throw new Error("No mailbox to empty");
	const errors: unknown[] = [];
	for (const id of ids) {
		try {
			await empty(id);
		} catch (error) {
			errors.push(error);
		}
	}
	if (errors.length > 0) throw errors[0];
}
