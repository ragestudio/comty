export { default, SpacesDatabase } from "./instance"

import db from "./instance"

// wipes the local spaces cache without touching the crypto key store
export async function clearSpacesCache(): Promise<void> {
	await Promise.all([
		db.groups.clear(),
		db.channels.clear(),
		db.members.clear(),
		db.members_counter.clear(),
		db.channel_messages.clear(),
		db.last_channels_message.clear(),
		db.direct_messages.clear(),
		db.users.clear(),
		db.chats_sync.clear(),
	])
}

export {
	attachPersister,
	detachPersister,
	getPersister,
	type SpacesPersister,
} from "./persistence"
