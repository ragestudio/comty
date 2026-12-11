import GroupChannelsModel from "@db/group_channels"
import ChannelKeysModel from "@db/e2e_channel_keys"

export interface StaleChannelEpoch {
	channel_id: string
	epoch: number
}

export async function markChannelEpochStale(
	channel_id: string,
): Promise<number | null> {
	const [latest] = await ChannelKeysModel.find(
		{
			channel_id,
		},
		{
			orderBy: {
				epoch: "desc",
			},
			limit: 1,
			raw: true,
		},
	)

	if (!latest || latest.stale === true) return null

	await ChannelKeysModel.update({
		channel_id,
		epoch: latest.epoch,
		stale: true,
	})

	return latest.epoch
}

// marks every chat channel of a group as requiring a new key epoch
export async function markGroupChannelEpochsStale(
	group_id: string,
): Promise<StaleChannelEpoch[]> {
	const channels = await GroupChannelsModel.find(
		{
			group_id,
		},
		{ raw: true },
	)

	const results: StaleChannelEpoch[] = []

	for (const channel of channels) {
		if (channel.kind !== "chat") continue

		try {
			const epoch = await markChannelEpochStale(channel._id)

			if (epoch === null) continue

			results.push({
				channel_id: channel._id,
				epoch,
			})

			if (global.websockets) {
				global.websockets.senders.toTopic(
					`chats:channel:${channel._id}`,
					"channel:key:rotation_required",
					{
						channel_id: channel._id,
						epoch,
					},
				)
			}
		} catch (error) {
			console.error(
				`Failed to mark epoch stale for channel ${channel._id}`,
				error,
			)
		}
	}

	return results
}
