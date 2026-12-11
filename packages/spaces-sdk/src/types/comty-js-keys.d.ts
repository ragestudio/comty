// type shim for the keys endpoint until the comty.js implements
declare module "comty.js/endpoints/keys" {
	export interface KeysDeviceBundle {
		device_id: string
		signing_public_key: string
		ecdh_public_key: string
		signed_prekey?: string
		signed_prekey_signature?: string
		fingerprint?: string
		supported_schemes?: string[]
		revoked?: boolean
	}

	export interface KeysUserBundle {
		user_id: string
		devices: KeysDeviceBundle[]
	}

	export interface KeysRegisterPayload {
		device_id: string
		signing_public_key: string
		ecdh_public_key: string
		signature: string
		supported_schemes?: string[]
		platform?: string
		label?: string
		signed_prekey?: string
		signed_prekey_signature?: string
	}

	export interface KeysBackupRecord {
		user_id?: string
		version: number
		kdf: string
		salt: string
		nonce: string
		ciphertext: string
		updated_at?: Date | string
	}

	export interface KeysModelType {
		devices: {
			register(payload: KeysRegisterPayload): Promise<Record<string, any>>
		}
		users: {
			getBundles(payload: {
				user_ids: string[]
				consume?: boolean
			}): Promise<KeysUserBundle[]>
		}
		channels: {
			getContext(
				channel_id: string,
				params?: { group_id?: string; peer_user_id?: string },
			): Promise<any>
			createEpoch(
				channel_id: string,
				payload: Record<string, any>,
			): Promise<any>
			getEnvelopes(
				channel_id: string,
				epoch: number | string,
				params?: {
					all?: boolean
					group_id?: string
					peer_user_id?: string
				},
			): Promise<any[]>
			uploadEnvelopes(
				channel_id: string,
				epoch: number | string,
				payload: Record<string, any>,
			): Promise<any>
		}
		backup: {
			get(): Promise<KeysBackupRecord | null>
			put(payload: KeysBackupRecord): Promise<Record<string, any>>
		}
	}

	const KeysModel: KeysModelType

	export default KeysModel
}
