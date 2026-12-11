import type { E2EBackupRecord } from "@comty/shared/types/e2e"
import type { DeviceIdentity } from "./identity"
import type {
	DmDecryptResult,
	DmDeviceTarget,
	DmEncryptedMessage,
	DmPlaintextPayload,
} from "./dm"
import type { SealedKey } from "./sealed"
import type { KeyStore } from "./storage/types"

import adapter from "../adapter"
import KeysModel from "comty.js/endpoints/keys"
import { KEY_STORE_NAMESPACE } from "./constants"

import { decryptIdentityBackup, encryptIdentityBackup } from "./backup"
import { getDeviceFingerprint, signDeviceRegistration } from "./identity"
import { decryptDm, encryptDm } from "./dm"
import {
	GROUP_SCHEME,
	createChannelKey,
	decryptGroup,
	encryptGroup,
	sealChannelKeyForDevice,
	unsealChannelKeyForDevice,
} from "./group"
import { MemoryKeyStore } from "./storage/memory"
import { createWebKeyStore } from "./storage/web"
import {
	loadDeviceIdentity,
	loadOrCreateDeviceIdentity,
	saveDeviceIdentity,
} from "./storage/identity"
import base_logger from "@comty/shared/utils/logger"

const logger = base_logger.child("crypto.runtime")

const TARGETS_TTL_MS = 60_000
const GROUP_CONTEXT_TTL_MS = 15_000
const GROUP_CONFLICT_RETRIES = 2
const GROUP_ENVELOPE_POLL_ATTEMPTS = 3
const GROUP_ENVELOPE_POLL_DELAY_MS = 200
const SUPPORTED_SCHEMES = ["x25519-xchacha20poly1305"]

interface CachedTargets {
	expiresAt: number
	devices: DmDeviceTarget[]
}

interface DeviceBundle {
	user_id?: string
	device_id: string
	ecdh_public_key: string
	revoked?: boolean
}

interface UserBundle {
	user_id: string
	devices: DeviceBundle[]
}

interface GroupContextDevice {
	device_id: string
	ecdh_public_key: string
	signing_public_key: string
}

interface GroupContextMember {
	user_id: string
	devices: GroupContextDevice[]
}

interface GroupEpochRecord {
	epoch: number
	scheme: string
	stale?: boolean
	creator_user_id?: string
	creator_device_id?: string
	created_at?: Date
}

interface GroupContext {
	channel_id: string
	kind: string
	group_id?: string
	epoch: GroupEpochRecord | null
	members: GroupContextMember[]
}

interface GroupEnvelopeRecord {
	user_id: string
	device_id: string
	epoch: number
	envelope: string
	scheme?: string
}

interface CachedGroupContext {
	context: GroupContext
	expiresAt: number
}

interface RuntimeState {
	store: KeyStore | null
	identity: DeviceIdentity | null
	identityPromise: Promise<DeviceIdentity> | null
	registrationPromise: Promise<DeviceIdentity> | null
	registered: boolean
	targets: Map<string, CachedTargets>
	groupKeys: Map<string, Uint8Array>
	groupContexts: Map<string, CachedGroupContext>
	groupKeyPromises: Map<string, Promise<{ epoch: number; key: Uint8Array }>>
}

const state: RuntimeState = {
	store: null,
	identity: null,
	identityPromise: null,
	registrationPromise: null,
	registered: false,
	targets: new Map(),
	groupKeys: new Map(),
	groupContexts: new Map(),
	groupKeyPromises: new Map(),
}

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

function getStore(): KeyStore {
	if (state.store) return state.store

	if (adapter.keyStore) {
		state.store = adapter.keyStore
		return state.store
	}

	if (typeof indexedDB !== "undefined") {
		state.store = createWebKeyStore()
	} else {
		state.store = new MemoryKeyStore()
	}

	return state.store
}

function deviceIdentityKey(user_id: string): string {
	return `${KEY_STORE_NAMESPACE}:device:identity:${user_id}`
}

function registrationKey(identity: DeviceIdentity): string {
	return `${KEY_STORE_NAMESPACE}:device:registered:${identity.user_id}:${identity.device_id}:${getDeviceFingerprint(identity)}`
}

function groupKeyCacheKey(channel_id: string, epoch: number): string {
	return `${channel_id}:${epoch}`
}

function clearGroupCache(): void {
	state.groupKeys.clear()
	state.groupContexts.clear()
	state.groupKeyPromises.clear()
}

function getPlatform(): string {
	const platform = (globalThis as Record<string, any>)?.navigator?.platform

	return typeof platform === "string" ? platform : "unknown"
}

export async function ensureDeviceIdentity(): Promise<DeviceIdentity> {
	const session = await adapter.sessionGetter()

	if (!session?.user_id) {
		throw new Error("missing session user")
	}

	if (state.identity && state.identity.user_id !== session.user_id) {
		state.identity = null
		state.identityPromise = null
		state.registrationPromise = null
		state.registered = false
		state.targets.clear()
		clearGroupCache()
	}

	if (state.identity) return state.identity
	if (state.identityPromise) return state.identityPromise

	state.identityPromise = (async () => {
		const store = getStore()
		const key = deviceIdentityKey(session.user_id as string)

		const identity = await loadOrCreateDeviceIdentity(store, {
			user_id: session.user_id,
			key,
		})

		state.registered = (await store.get(registrationKey(identity))) === "1"
		state.identity = identity

		return identity
	})().finally(() => {
		state.identityPromise = null
	})

	return state.identityPromise
}

export async function ensureDeviceRegistered(): Promise<DeviceIdentity> {
	const identity = await ensureDeviceIdentity()

	if (state.registered) return identity
	if (state.registrationPromise) return state.registrationPromise

	state.registrationPromise = (async () => {
		const store = getStore()
		const key = registrationKey(identity)

		if ((await store.get(key)) === "1") {
			state.registered = true
			return identity
		}

		await KeysModel.devices.register({
			device_id: identity.device_id,
			signing_public_key: identity.signing.public_key,
			ecdh_public_key: identity.ecdh.public_key,
			signature: signDeviceRegistration(identity, {
				supported_schemes: SUPPORTED_SCHEMES,
			}),
			supported_schemes: SUPPORTED_SCHEMES,
			platform: getPlatform(),
		})

		await store.set(key, "1")
		state.registered = true

		return identity
	})().finally(() => {
		state.registrationPromise = null
	})

	return state.registrationPromise
}

async function fetchTargets(user_id: string): Promise<DmDeviceTarget[]> {
	const cached = state.targets.get(user_id)

	if (cached && cached.expiresAt > Date.now()) {
		return cached.devices
	}

	const bundles = (await KeysModel.users.getBundles({
		user_ids: [user_id],
		consume: false,
	})) as UserBundle[]

	const bundle = Array.isArray(bundles)
		? bundles.find((item) => item.user_id === user_id)
		: null

	const devices: DmDeviceTarget[] = (bundle?.devices ?? [])
		.filter((device: DeviceBundle) => device.revoked !== true)
		.map((device: DeviceBundle) => ({
			user_id,
			device_id: device.device_id,
			ecdh_public_key: device.ecdh_public_key,
		}))

	// never cache an empty list, the peer may register right after this call
	if (devices.length > 0) {
		state.targets.set(user_id, {
			expiresAt: Date.now() + TARGETS_TTL_MS,
			devices,
		})
	}

	return devices
}

async function getDmTargets(
	from_user_id: string,
	to_user_id: string,
): Promise<DmDeviceTarget[]> {
	const [fromDevices, toDevices] = await Promise.all([
		fetchTargets(from_user_id),
		fetchTargets(to_user_id),
	])

	// never encrypt a message the peer cannot read
	if (toDevices.length === 0) {
		throw new Error("peer has no e2e devices")
	}

	const seen = new Set<string>()
	const targets: DmDeviceTarget[] = []

	for (const target of [...fromDevices, ...toDevices]) {
		const id = `${target.user_id}:${target.device_id}`

		if (seen.has(id)) continue

		seen.add(id)
		targets.push(target)
	}

	return targets
}

export interface EncryptDirectMessageInput {
	from_user_id: string
	to_user_id: string
	nonce: string
	payload: DmPlaintextPayload
}

export async function encryptDirectMessage(
	input: EncryptDirectMessageInput,
): Promise<DmEncryptedMessage> {
	const identity = await ensureDeviceRegistered()
	const targets = await getDmTargets(input.from_user_id, input.to_user_id)

	if (targets.length === 0) {
		throw new Error("no device keys available for this conversation")
	}

	return encryptDm({
		identity,
		from_user_id: input.from_user_id,
		to_user_id: input.to_user_id,
		nonce: input.nonce,
		targets,
		payload: input.payload,
	})
}

export async function decryptDirectMessage(
	message: any,
): Promise<DmDecryptResult> {
	const identity = await ensureDeviceIdentity()

	return decryptDm({
		identity,
		message,
		expectedFromUserId: message?.user_id,
		currentUserId: identity.user_id,
	})
}

async function fetchGroupContext(
	channel_id: string,
	group_id: string | undefined,
	force = false,
): Promise<GroupContext> {
	const cached = state.groupContexts.get(channel_id)

	if (!force && cached && cached.expiresAt > Date.now()) {
		return cached.context
	}

	const context = (await KeysModel.channels.getContext(channel_id, {
		group_id,
	})) as GroupContext

	state.groupContexts.set(channel_id, {
		context,
		expiresAt: Date.now() + GROUP_CONTEXT_TTL_MS,
	})

	return context
}

function getCachedGroupKey(
	channel_id: string,
	epoch: number,
): Uint8Array | null {
	return state.groupKeys.get(groupKeyCacheKey(channel_id, epoch)) ?? null
}

function cacheGroupKey(
	channel_id: string,
	epoch: number,
	key: Uint8Array,
): void {
	state.groupKeys.set(groupKeyCacheKey(channel_id, epoch), key)
}

async function fetchOwnChannelKey(
	channel_id: string,
	epoch: number,
	group_id: string | undefined,
): Promise<Uint8Array | null> {
	const identity = await ensureDeviceIdentity()

	const envelopes = (await KeysModel.channels.getEnvelopes(channel_id, epoch, {
		group_id,
	})) as GroupEnvelopeRecord[]

	const record = envelopes.find((item) => item.device_id === identity.device_id)

	if (!record) return null

	const sealed = JSON.parse(record.envelope) as SealedKey

	return unsealChannelKeyForDevice(identity, channel_id, epoch, sealed)
}

async function waitForOwnChannelKey(
	channel_id: string,
	epoch: number,
	group_id: string | undefined,
): Promise<Uint8Array | null> {
	for (let attempt = 0; attempt < GROUP_ENVELOPE_POLL_ATTEMPTS; attempt++) {
		const key = await fetchOwnChannelKey(channel_id, epoch, group_id)

		if (key) return key

		if (attempt < GROUP_ENVELOPE_POLL_ATTEMPTS - 1) {
			await delay(GROUP_ENVELOPE_POLL_DELAY_MS)
		}
	}

	return null
}

async function rotateGroupKey(
	channel_id: string,
	group_id: string | undefined,
	context: GroupContext,
	currentEpoch: number,
	attempt = 0,
): Promise<{ epoch: number; key: Uint8Array }> {
	const identity = await ensureDeviceRegistered()
	const epoch = currentEpoch + 1

	if (!context.members || context.members.length === 0) {
		throw new Error("group has no members")
	}

	const missingDevices = context.members.find(
		(member) => !member.devices || member.devices.length === 0,
	)

	// all or nothing, a member without keys would miss the message
	if (missingDevices) {
		throw new Error(`member ${missingDevices.user_id} has no e2e devices`)
	}

	const channelKey = createChannelKey()
	const envelopes = []

	for (const member of context.members) {
		for (const device of member.devices) {
			const sealed = sealChannelKeyForDevice(channelKey, channel_id, epoch, {
				user_id: member.user_id,
				device_id: device.device_id,
				ecdh_public_key: device.ecdh_public_key,
			})

			envelopes.push({
				user_id: member.user_id,
				device_id: device.device_id,
				scheme: GROUP_SCHEME,
				envelope: JSON.stringify(sealed),
			})
		}
	}

	try {
		await KeysModel.channels.createEpoch(channel_id, {
			epoch,
			scheme: GROUP_SCHEME,
			creator_device_id: identity.device_id,
			group_id,
		})
	} catch (error) {
		const status = (error as any)?.response?.status

		if (status !== 409 || attempt >= GROUP_CONFLICT_RETRIES) {
			throw error
		}

		// another client won the race, use its epoch
		const refreshed = await fetchGroupContext(channel_id, group_id, true)
		const latest = refreshed.epoch

		if (!latest) {
			return await rotateGroupKey(
				channel_id,
				group_id,
				refreshed,
				currentEpoch,
				attempt + 1,
			)
		}

		const key = await waitForOwnChannelKey(channel_id, latest.epoch, group_id)

		if (key) {
			cacheGroupKey(channel_id, latest.epoch, key)
			return { epoch: latest.epoch, key }
		}

		return await rotateGroupKey(
			channel_id,
			group_id,
			refreshed,
			latest.epoch,
			attempt + 1,
		)
	}

	await KeysModel.channels.uploadEnvelopes(channel_id, epoch, {
		group_id,
		envelopes,
	})

	cacheGroupKey(channel_id, epoch, channelKey)
	state.groupContexts.delete(channel_id)

	return { epoch, key: channelKey }
}

export async function ensureGroupKey(
	channel_id: string,
	group_id?: string,
): Promise<{ epoch: number; key: Uint8Array }> {
	const existing = state.groupKeyPromises.get(channel_id)

	if (existing) return existing

	const promise = (async () => {
		await ensureDeviceRegistered()

		const context = await fetchGroupContext(channel_id, group_id)
		const latest = context.epoch

		if (latest && latest.stale !== true) {
			const cached = getCachedGroupKey(channel_id, latest.epoch)

			if (cached) {
				return { epoch: latest.epoch, key: cached }
			}

			const key = await fetchOwnChannelKey(channel_id, latest.epoch, group_id)

			if (key) {
				cacheGroupKey(channel_id, latest.epoch, key)
				return { epoch: latest.epoch, key }
			}
		}

		const freshContext = await fetchGroupContext(channel_id, group_id, true)

		return await rotateGroupKey(
			channel_id,
			group_id,
			freshContext,
			freshContext.epoch?.epoch ?? 0,
		)
	})().finally(() => {
		if (state.groupKeyPromises.get(channel_id) === promise) {
			state.groupKeyPromises.delete(channel_id)
		}
	})

	state.groupKeyPromises.set(channel_id, promise)

	return promise
}

export interface EncryptGroupMessageInput {
	channel_id: string
	group_id?: string
	from_user_id: string
	nonce: string
	payload: DmPlaintextPayload
}

export async function encryptGroupMessage(input: EncryptGroupMessageInput) {
	if (typeof input.channel_id !== "string" || input.channel_id.length === 0) {
		throw new Error("missing channel id")
	}

	const identity = await ensureDeviceRegistered()
	const { epoch, key } = await ensureGroupKey(input.channel_id, input.group_id)

	return encryptGroup({
		identity,
		channel_id: input.channel_id,
		epoch,
		channel_key: key,
		from_user_id: input.from_user_id,
		nonce: input.nonce,
		payload: input.payload,
	})
}

function resolveMessageEpoch(message: any): number | null {
	const fromKeyId = Number.parseInt(String(message?.key_id ?? ""), 10)

	if (Number.isInteger(fromKeyId) && fromKeyId > 0) {
		return fromKeyId
	}

	try {
		const header = JSON.parse(message?.encryption_meta)

		if (Number.isInteger(header?.epoch) && header.epoch > 0) {
			return header.epoch
		}
	} catch {
		// ignore malformed headers
	}

	return null
}

export async function decryptGroupMessage(
	message: any,
	options: { channel_id: string; group_id?: string },
): Promise<DmDecryptResult> {
	if (
		typeof options?.channel_id !== "string" ||
		options.channel_id.length === 0
	) {
		return {
			decrypted: false,
			error: "missing channel id",
		}
	}

	const identity = await ensureDeviceIdentity()
	const epoch = resolveMessageEpoch(message)

	if (!epoch) {
		return {
			decrypted: false,
			error: "missing epoch",
		}
	}

	let key = getCachedGroupKey(options.channel_id, epoch)

	if (!key) {
		const fetched = await fetchOwnChannelKey(
			options.channel_id,
			epoch,
			options.group_id,
		)

		if (!fetched) {
			return {
				decrypted: false,
				error: "no key for this epoch",
			}
		}

		cacheGroupKey(options.channel_id, epoch, fetched)
		key = fetched
	}

	return decryptGroup({
		identity,
		channel_id: options.channel_id,
		epoch,
		channel_key: key,
		message,
		expectedFromUserId: message?.user_id,
	})
}

export function invalidateGroupKey(channel_id: string): void {
	state.groupContexts.delete(channel_id)

	const prefix = `${channel_id}:`

	for (const key of Array.from(state.groupKeys.keys())) {
		if (key.startsWith(prefix)) {
			state.groupKeys.delete(key)
		}
	}
}

export function invalidateCryptoTargets(user_id?: string): void {
	if (typeof user_id === "string") {
		state.targets.delete(user_id)
		return
	}

	state.targets.clear()
}

function resetIdentityState(): void {
	state.identity = null
	state.identityPromise = null
	state.registrationPromise = null
	state.registered = false
	state.targets.clear()
	clearGroupCache()
}

export function resetCryptoRuntime(): void {
	resetIdentityState()
}

export function getCryptoIdentity(): DeviceIdentity | null {
	return state.identity
}

export async function getCryptoKeyStore(): Promise<KeyStore> {
	return getStore()
}

async function fetchIdentityBackup(): Promise<E2EBackupRecord | null> {
	try {
		const record = (await KeysModel.backup.get()) as E2EBackupRecord | null

		// an empty body or a malformed record means there is no usable backup
		if (!record || typeof record !== "object") return null
		if (typeof record.ciphertext !== "string") return null

		return record
	} catch (error) {
		if ((error as any)?.response?.status === 404) return null

		throw error
	}
}

async function adoptBackupIdentity(
	record: E2EBackupRecord,
	passphrase: string,
	user_id: string,
): Promise<DeviceIdentity> {
	const identity = await decryptIdentityBackup(record, passphrase)

	if (identity.user_id && identity.user_id !== user_id) {
		throw new Error("identity backup belongs to another user")
	}

	identity.user_id = user_id

	await saveDeviceIdentity(getStore(), identity, deviceIdentityKey(user_id))

	resetIdentityState()
	state.identity = identity

	return identity
}

// local identity wins, the remote backup is only used on a fresh device
export async function restoreDeviceIdentity(
	passphrase: string,
): Promise<DeviceIdentity | null> {
	const session = await adapter.sessionGetter()

	if (!session?.user_id) return null

	logger.debug("Restoring local device identity")

	const user_id = session.user_id as string
	const store = getStore()
	const key = deviceIdentityKey(user_id)
	const local = await loadDeviceIdentity(store, key)

	if (local) return local

	const record = await fetchIdentityBackup()
	logger.debug(record)

	if (!record) return null

	return await adoptBackupIdentity(record, passphrase, user_id)
}

// stores an opaque copy of the identity encrypted with the login password
export async function syncDeviceBackup(
	passphrase: string,
): Promise<DeviceIdentity> {
	const identity = await ensureDeviceRegistered()
	const record = await encryptIdentityBackup(identity, passphrase)

	logger.debug("Syncing device key")
	await KeysModel.backup.put(record)

	return identity
}

// the remote backup is authoritative, so every device converges to the same
// identity and can decrypt messages encrypted for it
export async function restoreOrSyncDeviceBackup(
	passphrase: string,
): Promise<DeviceIdentity> {
	const session = await adapter.sessionGetter()

	if (!session?.user_id) {
		throw new Error("missing session user")
	}

	const user_id = session.user_id as string
	const local = await loadDeviceIdentity(getStore(), deviceIdentityKey(user_id))
	const record = await fetchIdentityBackup()

	if (record) {
		let restored: DeviceIdentity | null = null

		logger.debug("Restoring private key")

		try {
			restored = await adoptBackupIdentity(record, passphrase, user_id)
		} catch (error) {
			// a password change or a corrupt blob should not destroy the local keys
			if (!local) throw error

			console.warn("[e2e] could not restore the device key backup", error)
		}

		if (restored) {
			// make the restored device discoverable before peers encrypt to it
			try {
				await ensureDeviceRegistered()
			} catch (error) {
				console.error("[e2e] failed to register the restored device", error)
			}

			return restored
		}
	}

	// no usable backup, use or create the local identity and upload a fresh one
	return syncDeviceBackup(passphrase)
}
