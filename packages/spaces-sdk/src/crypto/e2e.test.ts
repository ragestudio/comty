import { describe, expect, it } from "vitest"

import { buildDeviceRegistrationPayload } from "@comty/shared/utils/e2e"
import { decryptDm, encryptDm } from "./dm"
import {
	createChannelKey,
	decryptGroup,
	encryptGroup,
	sealChannelKeyForDevice,
	unsealChannelKeyForDevice,
} from "./group"

import {
	CRYPTO_SCHEME_X25519_XCHACHA20,
	MemoryKeyStore,
	base64ToBytes,
	bytesToBase64,
	bytesToHex,
	clearDeviceIdentity,
	computeSafetyNumber,
	configureE2E,
	createDeviceIdentity,
	createEnvelope,
	decodeEnvelopeHeader,
	decryptAEAD,
	decryptAEADToText,
	deriveDeviceSharedKey,
	deriveKey,
	encryptAEAD,
	generateDeviceId,
	getCryptoProvider,
	getDeviceBundle,
	getDeviceFingerprint,
	getAttachmentCipher,
	hasCryptoProvider,
	hexToBytes,
	isEncryptionEnabledForScope,
	isEncryptionEnvelope,
	isE2EGloballyEnabled,
	listCryptoProviders,
	loadDeviceIdentity,
	loadOrCreateDeviceIdentity,
	parseDeviceIdentity,
	parseEnvelope,
	randomBytes,
	registerCryptoProvider,
	resetE2EConfig,
	serializeDeviceIdentity,
	serializeEnvelope,
	signDeviceRegistration,
	signPayload,
	unregisterCryptoProvider,
	verifyPayloadSignature,
	type CryptoProvider,
} from "./index"

describe("encoding", () => {
	it("roundtrips base64 and hex", () => {
		const bytes = randomBytes(32)

		expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(
			Array.from(bytes),
		)
		expect(Array.from(hexToBytes(bytesToHex(bytes)))).toEqual(Array.from(bytes))
	})

	it("generates stable device ids", () => {
		expect(generateDeviceId()).toHaveLength(32)
	})
})

describe("aead", () => {
	it("encrypts and decrypts with the same key and aad", () => {
		const key = randomBytes(32)
		const payload = encryptAEAD(key, "hello world", "chat:dm")

		expect(decryptAEADToText(key, payload, "chat:dm")).toBe("hello world")
	})

	it("fails with a different aad", () => {
		const key = randomBytes(32)
		const payload = encryptAEAD(key, "secret", "aad:a")

		expect(() => decryptAEAD(key, payload, "aad:b")).toThrow()
	})

	it("fails with a tampered ciphertext", () => {
		const key = randomBytes(32)
		const payload = encryptAEAD(key, "secret")
		const tampered = {
			...payload,
			ciphertext: bytesToBase64(new Uint8Array([1, 2, 3])),
		}

		expect(() => decryptAEAD(key, tampered)).toThrow()
	})
})

describe("kdf", () => {
	it("derives deterministic keys", () => {
		const input = randomBytes(32)

		expect(Array.from(deriveKey(input))).toEqual(Array.from(deriveKey(input)))
	})

	it("derives the same shared key for both peers", () => {
		const alice = createDeviceIdentity("alice")
		const bob = createDeviceIdentity("bob")

		const aliceKey = deriveDeviceSharedKey(alice, bob.ecdh.public_key)
		const bobKey = deriveDeviceSharedKey(bob, alice.ecdh.public_key)

		expect(Array.from(aliceKey)).toEqual(Array.from(bobKey))
	})
})

describe("identity", () => {
	it("creates a device identity with signing and ecdh keys", () => {
		const identity = createDeviceIdentity("user-1")
		const bundle = getDeviceBundle(identity)

		expect(identity.user_id).toBe("user-1")
		expect(bundle.device_id).toBe(identity.device_id)
		expect(bundle.signing_public_key).toBe(identity.signing.public_key)
		expect(bundle.ecdh_public_key).toBe(identity.ecdh.public_key)
		expect(bundle.fingerprint).toBe(getDeviceFingerprint(identity))
	})

	it("signs and verifies payloads", () => {
		const identity = createDeviceIdentity("user-1")
		const signature = signPayload(identity, "hello")

		expect(
			verifyPayloadSignature(identity.signing.public_key, "hello", signature),
		).toBe(true)
		expect(
			verifyPayloadSignature(identity.signing.public_key, "bye", signature),
		).toBe(false)
	})

	it("signs the device registration payload", () => {
		const identity = createDeviceIdentity("user-1")
		const signature = signDeviceRegistration(identity, {
			supported_schemes: [CRYPTO_SCHEME_X25519_XCHACHA20],
		})

		const payload = buildDeviceRegistrationPayload({
			user_id: "user-1",
			device_id: identity.device_id,
			signing_public_key: identity.signing.public_key,
			ecdh_public_key: identity.ecdh.public_key,
			supported_schemes: [CRYPTO_SCHEME_X25519_XCHACHA20],
		})

		expect(
			verifyPayloadSignature(identity.signing.public_key, payload, signature),
		).toBe(true)
	})

	it("serializes and parses identities", () => {
		const identity = createDeviceIdentity("user-1")
		const parsed = parseDeviceIdentity(serializeDeviceIdentity(identity))

		expect(parsed).toEqual(identity)
	})

	it("computes an order independent safety number", () => {
		const alice = createDeviceIdentity()
		const bob = createDeviceIdentity()

		expect(
			computeSafetyNumber(alice.ecdh.public_key, bob.ecdh.public_key),
		).toBe(computeSafetyNumber(bob.ecdh.public_key, alice.ecdh.public_key))
	})
})

describe("dm", () => {
	function target(identity: ReturnType<typeof createDeviceIdentity>) {
		return {
			user_id: identity.user_id as string,
			device_id: identity.device_id,
			ecdh_public_key: identity.ecdh.public_key,
		}
	}

	it("encrypts and decrypts for both devices", () => {
		const alice = createDeviceIdentity("alice")
		const bob = createDeviceIdentity("bob")

		const encrypted = encryptDm({
			identity: alice,
			from_user_id: "alice",
			to_user_id: "bob",
			nonce: "nonce-1",
			targets: [target(alice), target(bob)],
			payload: {
				text: "hola",
				sticker: "sticker-1",
				attachments: [{ url: "https://example.com/a.png", hash: "abc" }],
			},
		})

		const bobResult = decryptDm({
			identity: bob,
			message: encrypted,
			expectedFromUserId: "alice",
			currentUserId: "bob",
		})

		expect(bobResult.decrypted).toBe(true)
		expect(bobResult.text).toBe("hola")
		expect(bobResult.sticker).toBe("sticker-1")
		expect(bobResult.attachments?.[0]?.url).toBe("https://example.com/a.png")
		expect(bobResult.verified).toBe(true)

		const aliceResult = decryptDm({
			identity: alice,
			message: encrypted,
			expectedFromUserId: "alice",
			currentUserId: "alice",
		})

		expect(aliceResult.decrypted).toBe(true)
		expect(aliceResult.text).toBe("hola")
	})

	it("rejects a device without a wrapped key", () => {
		const alice = createDeviceIdentity("alice")
		const bob = createDeviceIdentity("bob")
		const eve = createDeviceIdentity("eve")

		const encrypted = encryptDm({
			identity: alice,
			from_user_id: "alice",
			to_user_id: "bob",
			nonce: "nonce-2",
			targets: [target(bob)],
			payload: { text: "secret" },
		})

		const result = decryptDm({ identity: eve, message: encrypted })

		expect(result.decrypted).toBe(false)
		expect(result.error).toBeDefined()
	})

	it("decrypts a cloned identity under another device id", () => {
		const alice = createDeviceIdentity("alice")
		const bob = createDeviceIdentity("bob")

		const encrypted = encryptDm({
			identity: alice,
			from_user_id: "alice",
			to_user_id: "bob",
			nonce: "nonce-clone",
			targets: [target(bob)],
			payload: { text: "secret" },
		})

		const clone = { ...bob, device_id: "cloned-device" }
		const result = decryptDm({
			identity: clone,
			message: encrypted,
			currentUserId: "bob",
		})

		expect(result.decrypted).toBe(true)
		expect(result.text).toBe("secret")
	})

	it("rejects a tampered ciphertext", () => {
		const alice = createDeviceIdentity("alice")
		const bob = createDeviceIdentity("bob")

		const encrypted = encryptDm({
			identity: alice,
			from_user_id: "alice",
			to_user_id: "bob",
			nonce: "nonce-3",
			targets: [target(bob)],
			payload: { text: "secret" },
		})

		const result = decryptDm({
			identity: bob,
			message: {
				...encrypted,
				message: bytesToBase64(new Uint8Array([1, 2, 3])),
			},
		})

		expect(result.decrypted).toBe(false)
	})
})

describe("group", () => {
	const channel_id = "channel-1"
	const epoch = 1

	function target(identity: ReturnType<typeof createDeviceIdentity>) {
		return {
			user_id: identity.user_id as string,
			device_id: identity.device_id,
			ecdh_public_key: identity.ecdh.public_key,
		}
	}

	it("seals the channel key for each device", () => {
		const channelKey = createChannelKey()
		const identities = [
			createDeviceIdentity("alice"),
			createDeviceIdentity("bob"),
			createDeviceIdentity("carol"),
		]

		for (const identity of identities) {
			const sealed = sealChannelKeyForDevice(
				channelKey,
				channel_id,
				epoch,
				target(identity),
			)
			const unsealed = unsealChannelKeyForDevice(
				identity,
				channel_id,
				epoch,
				sealed,
			)

			expect(Array.from(unsealed)).toEqual(Array.from(channelKey))
		}
	})

	it("rejects a channel key envelope from another epoch", () => {
		const identity = createDeviceIdentity("alice")
		const channelKey = createChannelKey()
		const sealed = sealChannelKeyForDevice(
			channelKey,
			channel_id,
			epoch,
			target(identity),
		)

		expect(() =>
			unsealChannelKeyForDevice(identity, channel_id, epoch + 1, sealed),
		).toThrow()
	})

	it("encrypts and decrypts a group message", () => {
		const alice = createDeviceIdentity("alice")
		const bob = createDeviceIdentity("bob")
		const channelKey = createChannelKey()

		const encrypted = encryptGroup({
			identity: alice,
			channel_id,
			epoch,
			channel_key: channelKey,
			from_user_id: "alice",
			nonce: "group-nonce-1",
			payload: { text: "hola grupo", sticker: "sticker-2" },
		})

		const result = decryptGroup({
			identity: bob,
			channel_id,
			epoch,
			channel_key: channelKey,
			message: encrypted,
			expectedFromUserId: "alice",
		})

		expect(result.decrypted).toBe(true)
		expect(result.text).toBe("hola grupo")
		expect(result.sticker).toBe("sticker-2")
		expect(result.verified).toBe(true)
	})

	it("rejects a mismatched epoch", () => {
		const alice = createDeviceIdentity("alice")
		const bob = createDeviceIdentity("bob")
		const channelKey = createChannelKey()

		const encrypted = encryptGroup({
			identity: alice,
			channel_id,
			epoch,
			channel_key: channelKey,
			from_user_id: "alice",
			nonce: "group-nonce-2",
			payload: { text: "secret" },
		})

		const result = decryptGroup({
			identity: bob,
			channel_id,
			epoch: epoch + 1,
			channel_key: channelKey,
			message: encrypted,
		})

		expect(result.decrypted).toBe(false)
	})
})

describe("attachments", () => {
	it("uses the passthrough cipher by default", async () => {
		const cipher = getAttachmentCipher()
		const data = randomBytes(8)
		const meta = { url: "https://example.com/a.png", hash: "hash" }

		expect(cipher.scheme).toBe("none")

		const encrypted = await cipher.encrypt({ data, meta })

		expect(encrypted.data).toBe(data)
		expect(encrypted.meta).toBe(meta)
		expect(
			await cipher.decrypt({
				data: encrypted.data,
				meta: encrypted.meta,
			}),
		).toBe(data)
	})
})

describe("envelope", () => {
	it("creates, reads and parses an envelope", () => {
		const identity = createDeviceIdentity("user-1")
		const envelope = createEnvelope({
			scheme: CRYPTO_SCHEME_X25519_XCHACHA20,
			key_id: "epoch-1",
			sender_device_id: identity.device_id,
			header: { counter: 1 },
			ciphertext: "cipher",
		})

		expect(isEncryptionEnvelope(envelope)).toBe(true)
		expect(decodeEnvelopeHeader(envelope)).toEqual({ counter: 1 })
		expect(parseEnvelope(serializeEnvelope(envelope))).toEqual(envelope)
	})

	it("rejects invalid envelopes", () => {
		expect(isEncryptionEnvelope({ scheme: "x" })).toBe(false)
		expect(() => parseEnvelope("{}")).toThrow()
	})
})

describe("storage", () => {
	it("creates and reuses a device identity", async () => {
		const store = new MemoryKeyStore()
		const first = await loadOrCreateDeviceIdentity(store, { user_id: "user-1" })
		const second = await loadOrCreateDeviceIdentity(store)

		expect(second.device_id).toBe(first.device_id)
		expect(second.user_id).toBe("user-1")

		await clearDeviceIdentity(store)

		expect(await loadDeviceIdentity(store)).toBeNull()
	})
})

describe("registry", () => {
	it("registers and removes providers", () => {
		const provider: CryptoProvider = {
			scheme: "test-scheme",
			encryptMessage: async () => {
				throw new Error("not implemented")
			},
			decryptMessage: async () => ({ plaintext: "" }),
		}

		registerCryptoProvider(provider)

		expect(hasCryptoProvider("test-scheme")).toBe(true)
		expect(getCryptoProvider("test-scheme")).toBe(provider)
		expect(listCryptoProviders()).toContain("test-scheme")

		unregisterCryptoProvider("test-scheme")

		expect(hasCryptoProvider("test-scheme")).toBe(false)
	})
})

describe("flags", () => {
	it("respects the runtime flag and room policy", () => {
		configureE2E({ enabled: true })

		expect(isE2EGloballyEnabled()).toBe(true)
		expect(isEncryptionEnabledForScope({ policy: "disabled" })).toBe(false)
		expect(isEncryptionEnabledForScope({ policy: "required" })).toBe(true)
		expect(isEncryptionEnabledForScope({ policy: "auto" })).toBe(true)

		configureE2E({ enabled: false })

		expect(isEncryptionEnabledForScope({ policy: "auto" })).toBe(false)
		expect(isEncryptionEnabledForScope({ policy: "required" })).toBe(true)

		resetE2EConfig()
	})
})
