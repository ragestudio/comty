import type { KeyStore } from "./types"

export interface WebKeyStoreOptions {
	dbName?: string
	storeName?: string
}

export function createWebKeyStore(options: WebKeyStoreOptions = {}): KeyStore {
	const dbName = options.dbName ?? "comty_e2e_keys"
	const storeName = options.storeName ?? "keys"

	let database: Promise<IDBDatabase> | null = null

	const open = () => {
		if (database) return database

		database = new Promise((resolve, reject) => {
			if (typeof indexedDB === "undefined") {
				reject(new Error("indexeddb is not available"))
				return
			}

			const request = indexedDB.open(dbName, 1)

			request.onupgradeneeded = () => {
				const db = request.result

				if (!db.objectStoreNames.contains(storeName)) {
					db.createObjectStore(storeName)
				}
			}

			request.onsuccess = () => resolve(request.result)
			request.onerror = () =>
				reject(request.error ?? new Error("failed to open key store"))
		})

		return database
	}

	const run = <T>(
		mode: IDBTransactionMode,
		action: (store: IDBObjectStore) => IDBRequest<T>,
	): Promise<T> => {
		return open().then((db) => {
			return new Promise((resolve, reject) => {
				const transaction = db.transaction(storeName, mode)
				const request = action(transaction.objectStore(storeName))

				request.onsuccess = () => resolve(request.result)
				request.onerror = () =>
					reject(request.error ?? new Error("key store request failed"))
				transaction.onerror = () =>
					reject(transaction.error ?? new Error("key store transaction failed"))
			})
		})
	}

	return {
		get: async (key) => {
			const value = await run<string | null>("readonly", (store) =>
				store.get(key) as IDBRequest<string | null>,
			)

			return value ?? null
		},
		set: async (key, value) => {
			await run("readwrite", (store) => store.put(value, key))
		},
		delete: async (key) => {
			await run("readwrite", (store) => store.delete(key))
		},
	}
}
