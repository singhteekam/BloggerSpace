// `npm run test:build`: a production build that talks only to the stub backend.
// Do not deploy the result: its API address is the stub.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createStub, testEnv } from "./helpers/stub-backend.mjs";

const stub = createStub();
await stub.start();
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "build"], { env: testEnv, stdio: "inherit" });
child.on("exit", async (code) => {
  await stub.stop();
  if (code === 0) writeFileSync(".next/STUB_BUILD", "");
  process.exit(code ?? 1);
});
