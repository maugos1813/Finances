#!/usr/bin/env node
/**
 * Copia todos los datos de una base PostgreSQL a otra (p. ej. Render → Neon).
 *
 *   cd apps/api && node scripts/copiar-base.mjs
 *
 * Pide las dos URLs de conexión sin mostrarlas en pantalla (o las toma de
 * ORIGEN_URL y DESTINO_URL). Crea las tablas en el destino con
 * `prisma migrate deploy`, copia fila por fila y compara los conteos.
 * No modifica la base de origen. Se detiene si el destino ya tiene datos.
 */
import { spawnSync } from "node:child_process";
import pg from "pg";

// Fechas como texto tal cual: así no se corren por la zona horaria del computador.
for (const oid of [1082, 1114, 1184]) pg.types.setTypeParser(oid, (v) => v);

// Orden que respeta las relaciones (padres antes que hijos).
const TABLES = ["User", "Passkey", "MonthClose", "SavingsGoal", "Recurring", "RecurringRun", "Income", "Tithe", "Expense", "Budget", "SavingsEntry"];

function askHidden(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    let value = "";
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode?.(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write(`  (${value.length} caracteres)\n`);
          return resolve(value.trim());
        }
        if (ch === "\u0003") process.exit(130); // Ctrl+C
        if (ch === "\u007f") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

const hostOf = (url) => {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
};

async function main() {
  console.log("\nCopiar datos de una base PostgreSQL a otra\n");
  let source = process.env.ORIGEN_URL || (await askHidden("Pega la URL de ORIGEN (Render, External Database URL): "));
  let target = process.env.DESTINO_URL || (await askHidden("Pega la URL de DESTINO (Neon): "));
  for (const [name, url] of [["origen", source], ["destino", target]]) {
    if (!/^postgres(ql)?:\/\//.test(url) || !hostOf(url)) throw new Error(`La URL de ${name} no parece válida (debe empezar con postgresql://)`);
  }
  if (source === target) throw new Error("El origen y el destino son la misma base");
  // Bases en la nube (Render, Neon) exigen SSL; la URL externa de Render no lo indica.
  const withSsl = (url) => {
    const u = new URL(url);
    if (!["localhost", "127.0.0.1"].includes(u.hostname) && !u.searchParams.has("sslmode")) u.searchParams.set("sslmode", "require");
    return u.toString();
  };
  source = withSsl(source);
  target = withSsl(target);
  console.log(`Origen:  ${hostOf(source)}`);
  console.log(`Destino: ${hostOf(target)}\n`);

  const src = new pg.Client({ connectionString: source });
  const dst = new pg.Client({ connectionString: target });
  await src.connect();
  await dst.connect();

  console.log("1/3  Creando las tablas en el destino (prisma migrate deploy)…");
  const migrate = spawnSync("node_modules/.bin/prisma", ["migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: target },
    encoding: "utf8",
  });
  if (migrate.status !== 0) {
    console.error(migrate.stdout?.split(target).join("***"), migrate.stderr?.split(target).join("***"));
    throw new Error("No se pudieron crear las tablas en el destino");
  }

  const existing = await dst.query('SELECT count(*)::int AS n FROM "User"');
  if (existing.rows[0].n > 0) throw new Error("El destino ya tiene usuarios. No copio nada para no mezclar datos.");

  console.log("2/3  Copiando datos…");
  await dst.query("BEGIN");
  try {
    for (const table of TABLES) {
      const { rows, fields } = await src.query(`SELECT * FROM "${table}"`);
      const cols = fields.map((f) => `"${f.name}"`).join(", ");
      for (let i = 0; i < rows.length; i += 200) {
        const batch = rows.slice(i, i + 200);
        const params = [];
        const values = batch.map((row) => {
          const ph = fields.map((f) => {
            params.push(row[f.name]);
            return `$${params.length}`;
          });
          return `(${ph.join(", ")})`;
        });
        await dst.query(`INSERT INTO "${table}" (${cols}) VALUES ${values.join(", ")}`, params);
      }
      console.log(`     ${table.padEnd(14)} ${rows.length} fila(s)`);
    }
    await dst.query("COMMIT");
  } catch (e) {
    await dst.query("ROLLBACK");
    throw e;
  }

  console.log("3/3  Verificando…");
  let ok = true;
  for (const table of TABLES) {
    const [a, b] = await Promise.all([
      src.query(`SELECT count(*)::int AS n FROM "${table}"`),
      dst.query(`SELECT count(*)::int AS n FROM "${table}"`),
    ]);
    if (a.rows[0].n !== b.rows[0].n) {
      ok = false;
      console.log(`     ✗ ${table}: origen ${a.rows[0].n}, destino ${b.rows[0].n}`);
    }
  }
  await src.end();
  await dst.end();
  if (!ok) throw new Error("Los conteos no coinciden");
  console.log("\n✓ Listo: todos los datos se copiaron y los conteos coinciden.\n");
}

main().catch((e) => {
  console.error(`\n✗ ${e.message}\n`);
  process.exit(1);
});
