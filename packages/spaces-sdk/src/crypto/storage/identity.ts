import { DEVICE_IDENTITY_KEY } from "../constants"
import {
	createDeviceIdentity,
	parseDeviceIdentity,
	serializeDeviceIdentity,
	type DeviceIdentity,
} from "../identity"
import type { KeyStore } from "./types"

export interface LoadDeviceIdentityOptions {
	user_id?: string
	key?: string
}

export async function saveDeviceIdentity(
	store: KeyStore,
	identity: DeviceIdentity,
	key: string = DEVICE_IDENTITY_KEY,
): Promise<void> {
	await store.set(key, serializeDeviceIdentity(identity))
}

export async function loadDeviceIdentity(
	store: KeyStore,
	key: string = DEVICE_IDENTITY_KEY,
): Promise<DeviceIdentity | null> {
	const value = await store.get(key)

	if (!value) return null

	return parseDeviceIdentity(value)
}

export async function loadOrCreateDeviceIdentity(
	store: KeyStore,
	options: LoadDeviceIdentityOptions = {},
): Promise<DeviceIdentity> {
	const key = options.key ?? DEVICE_IDENTITY_KEY
	const existing = await loadDeviceIdentity(store, key)

	if (existing) {
		if (options.user_id && !existing.user_id) {
			existing.user_id = options.user_id
			await saveDeviceIdentity(store, existing, key)
		}

		return existing
	}

	const identity = createDeviceIdentity(options.user_id)

	await saveDeviceIdentity(store, identity, key)

	return identity
}

export async function clearDeviceIdentity(
	store: KeyStore,
	key: string = DEVICE_IDENTITY_KEY,
): Promise<void> {
	await store.delete(key)
}
