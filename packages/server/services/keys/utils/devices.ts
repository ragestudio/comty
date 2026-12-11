export interface PublicDevice {
	user_id: string
	device_id: string
	signing_public_key: string
	ecdh_public_key: string
	signed_prekey?: string
	signed_prekey_signature?: string
	fingerprint?: string
	label?: string
	platform?: string
	supported_schemes?: string[]
	created_at?: Date
	updated_at?: Date
	revoked?: boolean
	revoked_at?: Date
}

export function toPublicDevice(device: any): PublicDevice {
	return {
		user_id: device.user_id,
		device_id: device.device_id,
		signing_public_key: device.signing_public_key,
		ecdh_public_key: device.ecdh_public_key,
		signed_prekey: device.signed_prekey,
		signed_prekey_signature: device.signed_prekey_signature,
		fingerprint: device.fingerprint,
		label: device.label,
		platform: device.platform,
		supported_schemes: device.supported_schemes ?? [],
		created_at: device.created_at,
		updated_at: device.updated_at,
		revoked: device.revoked === true,
		revoked_at: device.revoked_at,
	}
}
