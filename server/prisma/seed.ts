import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  // Only a brand-new database gets the default admin. deploy.bat runs this every time, so an admin
  // that was renamed (or any other active admin) must not bring admin/admin back.
  const admins = await prisma.user.count({ where: { role: 'ADMIN', isActive: true } });
  if (admins > 0 || (await prisma.user.findUnique({ where: { username: 'admin' } }))) {
    console.log('An admin already exists, skipping.');
    return;
  }
  await prisma.user.create({
    data: {
      username: 'admin',
      passwordHash: await bcrypt.hash('admin', 10),
      displayName: 'Administrator',
      role: 'ADMIN',
      mustChangePassword: true,
    },
  });
  console.log('Created default admin (username: admin, password: admin).');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
