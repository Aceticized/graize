import { rmSync } from "node:fs";
import path from "node:path";

const dataDir = process.env.GRAIZE_LOCAL_DATA_DIR?.trim()
  ? path.resolve(process.env.GRAIZE_LOCAL_DATA_DIR.trim())
  : path.join(process.cwd(), ".data");

rmSync(dataDir, { recursive: true, force: true });
console.log(`Local database and uploads cleared: ${dataDir}`);
