import { describe, expect, it } from "vitest"
import { FFMPEGLib } from "./index"

describe("FFMPEGLib", () => {
	it("passes arguments without shell interpretation", async () => {
		const lib = new FFMPEGLib()
		const input = "file; touch /tmp/should-not-exist"

		const output = await lib.exec(process.execPath, {
			args: [
				"-e",
				"process.stdout.write(process.argv[process.argv.length - 1])",
				input,
			],
		})

		expect(output).toBe(input)
	})

	it("rejects non-array args", async () => {
		const lib = new FFMPEGLib()

		await expect(lib.exec(process.execPath, { args: "-e 1" })).rejects.toThrow(
			"args must be an array",
		)
	})

	it("rejects relative binary paths", async () => {
		const lib = new FFMPEGLib()

		await expect(lib.exec("ffmpeg", { args: [] })).rejects.toThrow(
			"Binary path must be absolute",
		)
	})

	it("rejects with an Error when no binary is provided", async () => {
		const lib = new FFMPEGLib()

		await expect(lib.exec(null)).rejects.toBeInstanceOf(Error)
	})
})
