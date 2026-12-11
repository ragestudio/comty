import DevicesModel from "@db/e2e_devices"
import OneTimePrekeysModel from "@db/e2e_one_time_prekeys"

export interface DevicePrekey {
	prekey_id: string
	public_key: string
}

export interface DeviceBundle {
	device_id: string
	signing_public_key: string
	ecdh_public_key: string
	signed_prekey?: string
	signed_prekey_signature?: string
	fingerprint?: string
	supported_schemes: string[]
	prekey: DevicePrekey | null
	created_at?: Date
	updated_at?: Date
}

export interface UserDeviceBundle {
	user_id: string
	devices: DeviceBundle[]
}

async function takePrekey(
	user_id: string,
	device_id: string,
	consume: boolean,
): Promise<DevicePrekey | null> {
	const prekeys = await OneTimePrekeysModel.find(
		{
			user_id,
			device_id,
		},
		{ raw: true },
	)

	const available = prekeys.filter((prekey) => prekey.used !== true)

	if (available.length === 0) return null

	const prekey = available[0]

	// best effort consumption, a concurrent fetch may reuse the same prekey
	if (consume) {
		await OneTimePrekeysModel.update({
			user_id,
			device_id,
			prekey_id: prekey.prekey_id,
			used: true,
			used_at: new Date(),
		})
	}

	return {
		prekey_id: prekey.prekey_id,
		public_key: prekey.public_key,
	}
}

export async function getDeviceBundles(
	user_ids: string[],
	options: { consume?: boolean } = {},
): Promise<UserDeviceBundle[]> {
	const consume = options.consume !== false
	const uniqueIds = Array.from(new Set(user_ids))
	const results: UserDeviceBundle[] = []

	for (const user_id of uniqueIds) {
		const devices = await DevicesModel.find(
			{
				user_id,
			},
			{ raw: true },
		)

		const activeDevices = devices.filter((device) => device.revoked !== true)
		const bundles: DeviceBundle[] = []

		for (const device of activeDevices) {
			const prekey = await takePrekey(user_id, device.device_id, consume)

			bundles.push({
				device_id: device.device_id,
				signing_public_key: device.signing_public_key,
				ecdh_public_key: device.ecdh_public_key,
				signed_prekey: device.signed_prekey,
				signed_prekey_signature: device.signed_prekey_signature,
				fingerprint: device.fingerprint,
				supported_schemes: device.supported_schemes ?? [],
				prekey,
				created_at: device.created_at,
				updated_at: device.updated_at,
			})
		}

		results.push({
			user_id,
			devices: bundles,
		})
	}

	return results
}
