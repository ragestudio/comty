import { authManager } from "comty.js/core/auth"
import client from "comty.js/core/client"
import session from "comty.js/core/session"

import { isE2EGloballyEnabled } from "@comty/spaces-sdk/crypto/flags"
import { restoreOrSyncDeviceBackup } from "@comty/spaces-sdk/crypto/runtime"

import Login from "@components/Login"

let initialized = false
// kept in memory only while the login handler runs, never persisted
let loginPassword: string | null = null

export type AuthBehaviors = {
	onLogin?: () => unknown | Promise<unknown>
	onLogout?: () => unknown | Promise<unknown>
	onInvalidSession?: () => unknown | Promise<unknown>
	onDisabledAccount?: () => unknown | Promise<unknown>
}

export function setLoginPassword(value: string | null | undefined): void {
	loginPassword = typeof value === "string" && value.length > 0 ? value : null
}

export function takeLoginPassword(): string | null {
	const value = loginPassword

	loginPassword = null

	return value
}

export function clearLoginPassword(): void {
	loginPassword = null
}

const syncUser = () => {
	const user = authManager.user

	if (user) {
		app.userData = user
	} else {
		delete app.userData
	}
}

const applyEarlyUserData = () => {
	const decoded = session.decodedToken as any

	if (!decoded) return

	app.userData = {
		_id: decoded.user_id,
		username: decoded.username,
		flags: decoded.flags ?? [],
	}
}

const emitBehavior = (behaviors: AuthBehaviors, name: keyof AuthBehaviors) => {
	if (typeof behaviors[name] === "function") {
		return behaviors[name]!()
	}
}

export function initAuth(runtime: any, behaviors: AuthBehaviors = {}) {
	if (!initialized) {
		initialized = true

		runtime.registerPublicField("auth", {
			login: () =>
				app.layout.draggable.open("login", Login, {
					componentProps: { onDone: () => {} },
				}),
			logout: (confirm = false) => {
				if (confirm === true) return authManager.logout()

				app.layout.modal.confirm({
					headerText: "Logout",
					descriptionText: "Are you sure you want to logout?",
					onConfirm: () => authManager.logout(),
				})
			},
			state: () => authManager.state,
			user: () => authManager.user,
		})

		client.eventBus.on("auth:ready", () => {
			syncUser()
			app.eventBus.emit("authmanager:authed")
		})

		client.eventBus.on("auth:login_success", async () => {
			const password = takeLoginPassword()

			await authManager.adopt()

			// restore the identity on a new device, or refresh the backup
			if (password && isE2EGloballyEnabled()) {
				try {
					await restoreOrSyncDeviceBackup(password)
				} catch (error) {
					console.warn("[e2e] failed to restore the device key backup", error)
				}
			}

			syncUser()
			app.eventBus.emit("authmanager:login")
			await emitBehavior(behaviors, "onLogin")

			app.eventBus.emit("authmanager:authed")
		})

		client.eventBus.on("auth:logout_success", async () => {
			clearLoginPassword()
			syncUser()
			app.eventBus.emit("authmanager:logout")
			await emitBehavior(behaviors, "onLogout")
		})

		client.eventBus.on("session:refreshed", () => {
			syncUser()
			app.eventBus.emit("authmanager:refresh")
		})

		client.eventBus.on("session:invalid", async () => {
			clearLoginPassword()
			app.eventBus.emit("authmanager:invalidSession")
			await emitBehavior(behaviors, "onInvalidSession")
		})
	}

	return {
		initialize: async () => {
			await session.restore()
			applyEarlyUserData()

			return authManager.start()
		},
	}
}

export default initAuth
