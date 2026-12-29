import { createHash } from "node:crypto";

// JavaScript examples in published blogs that were read and tried on 29 Dec 2026: they need nothing
// but the language itself. A changed example has a new fingerprint and loses the button until it is
// reviewed again. Server only.
const REVIEWED = new Set([
  "a82295031c267cb2c38d89d7", "6bc36a84fb27febb302a1e48", "1227eba6ec54da3634d33ba2", "6426d3681695566e4720d3c7",
  "851c8eec5bb0d975ed5631cd", "da056f7838564351a4205a3a", "20fdd9e64bbc15f34c322ac9", "d97002a22ec3655ae4592940",
  "7dd2e19ca804c0d6400019ec", "2c73a33afb9deb6a4a9c8592", "3e9bcf5b8f10c21bf5aae213", "8cf778950198e01fb3faa5e1",
  "f8a706921303c5b9fd88f993", "aa8a5d0261326e93fff206ef", "f695c87f5933aea409c379c5", "78cd8615a16ca69f95152310",
  "29c3d43aae33ee6defd1f05e", "032e6cd12ea724079d4e1d17", "5acad15b67d8911c0d7e9c28", "44f10e38881bf5ea5497ea4f",
  "e6fbd4d8c39a887146641aa5", "2452a90de850b59d20d291c2", "6159623e838b01d5519adf36", "804c4689e12fd26bf96385e5",
  "5bfa5766b840d4a2aff13d7d", "cd1390f92140f9b786243bf5", "1fa1684aa2da03f02dd7d801", "bf631ad07da6408ca104eb10",
  "f5e527ae59c1dad8e615ce06", "b657abbf357ba338b6c69537", "54b2df3d80a07d08a1634256", "262a4f8a043e254a065f2f77",
  "93384e9720ced2713bf31217", "d56cbc55be0aff9206e03cff", "d09fe05a6e882bbf959adfdd", "2e7258054a145e7aebd0bf3e",
  "6f02bdf00c23e0abf84b8e13", "612d012ff0d535272f87120e", "5f0b9e98e929ccd02e88f625", "5a1b64eff3959e373f82349c",
  "a517a75ecc695a350ababf6e", "415f73874a5e81faaf42ff4e", "8c2aa1a62e8b2b0f3d7a19a0", "4b9f6e6058f116d3e917cf7a",
  "c5a3ff298c8cc203a730c031", "50d1b1dc145015fc382522bd", "4c21805f5fbd372c8f1f6d7b", "7d083afc2e3db4623c958d23",
  "9474bf850d3d41c10c93e2e1", "68fcf305d4205696313adb96", "ae0115ed733ea523574ca8eb", "b20872bdd08980d1095b33a6",
  "e610ca7036ba18170ef1aab7",
]);

export const isReviewedSnippet = (source: string) =>
  REVIEWED.has(createHash("sha256").update(source.replace(/\r\n?/g, "\n").replace(/[ \t\u00a0]+$/gm, "").trim()).digest("hex").slice(0, 24));
