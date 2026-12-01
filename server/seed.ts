import 'dotenv/config';
import crypto from 'crypto';
import { hashPassword } from './auth';
import { getServerConfig } from './config';
import { openDatabase } from './db';
import { seedDemoDataset } from './seedData';

async function main() {
  const cfg = getServerConfig();
  const db = await openDatabase(cfg.databaseUrl);

  const argPwd = process.argv
    .find((a) => a.startsWith('--password='))
    ?.split('=')[1];

  const adminPassword =
    argPwd ||
    cfg.adminInitialPassword ||
    `Wilaya16!${crypto.randomBytes(4).toString('hex')}`;

  const demoPassword =
    process.env.SEED_DEMO_PASSWORD?.trim() ||
    `Scooter16!${crypto.randomBytes(3).toString('hex')}`;

  const created = await seedDemoDataset(db, cfg.uploadDir, {
    adminPassword,
    demoPassword,
    includeBaselineAnomalies: true,
  });

  // If admin already existed and explicit password was provided via env or CLI, synchronize it
  if (argPwd || cfg.adminInitialPassword) {
    const hash = await hashPassword(adminPassword);
    await db.run(
      `UPDATE users
       SET password_hash = $1, must_change_password = 0, active = 1, updated_at = now()
       WHERE username = 'admin'`,
      [hash]
    );
  }

  console.log('Base PostgreSQL initialisée avec succès.');
  if (created.length === 0) {
    console.log('Les comptes de démonstration existent déjà.');
  } else {
    console.log('Comptes créés :');
    for (const acc of created) {
      const pwdInfo =
        acc.role === 'admin'
          ? cfg.adminInitialPassword || argPwd
            ? '(mot de passe configuré via env/--password)'
            : adminPassword
          : acc.temporaryPassword;
      console.log(
        ` - [${acc.role}] ${acc.username} (${acc.fullName}) -> mot de passe: ${pwdInfo}`
      );
    }
  }

  await db.close();
}

main().catch((err) => {
  console.error('Échec du seed :', err);
  process.exit(1);
});
