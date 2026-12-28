import { configDefaults, defineConfig } from "vitest/config"
import path from "path"

export default defineConfig({
	test: {
		environment: "node",
		globals: true,
		setupFiles: [],
		testTimeout: 30000,
		exclude: [...configDefaults.exclude, "**/*.spec.{ts,js}"],
		coverage: {
			provider: "v8",
			reporter: ["text", "json", "html"],
			include: ["**/*.{ts,js}"],
			exclude: [
				"**/node_modules/**",
				"**/*.spec.{ts,js}",
				"**/*.test.{ts,js}",
				"**/dist/**",
			],
		},
	},
	resolve: {
		alias: {
			"^@shared-classes/Scylla$": path.resolve(
				__dirname,
				"classes/Scylla/index.ts",
			),
			"^@shared-classes/Scylla/(.*)$": path.resolve(
				__dirname,
				"classes/Scylla/$1",
			),
			"@shared-classes": path.resolve(__dirname, "classes"),
			"@shared-utils": path.resolve(__dirname, "utils"),
			"@shared-middlewares": path.resolve(__dirname, "middlewares"),
			"@classes": path.resolve(__dirname, "services/files/classes"),
			"@services": path.resolve(__dirname, "services"),
			"@db": path.resolve(__dirname, "../shared/db"),
			"@db_models": path.resolve(__dirname, "db_models"),
			"@comty/shared": path.resolve(__dirname, "../shared"),
		},
	},
})
