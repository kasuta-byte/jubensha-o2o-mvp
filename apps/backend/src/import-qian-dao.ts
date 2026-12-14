import "dotenv/config";
import { createStateStore } from "./create-store.js";
import { qianDaoScripts } from "./qian-dao-scripts.js";

const store = await createStateStore();
try {
  if (!store.mutate) throw new Error("Script imports require an atomic state store");
  const count = await store.mutate((state) => {
    const existingIds = new Set(state.scripts.map((script) => script.id));
    const imported = qianDaoScripts.filter((script) => !existingIds.has(script.id));
    state.scripts.push(...imported);
    return imported.length;
  });
  console.log(`Imported ${count} QianDao scripts; ${qianDaoScripts.length - count} already existed.`);
} finally {
  await store.close?.();
}
