import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { currentTotp } from "../src/lib/totp";
import { decryptSecret } from "../src/lib/crypto";

// Usage: npm run totp -- <staff-email>
// Prints the current 6-digit TOTP code for a seeded staff account so you can
// sign in to the admin dashboard during local development.
async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("Usage: npm run totp -- <staff-email>");
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || !user.totpEnabled || !user.totpSecret) {
      console.error(`No 2FA-enabled account found for ${email}`);
      process.exit(1);
    }
    const secret = decryptSecret(user.totpSecret);
    const code = currentTotp(secret);
    const secondsLeft = 30 - (Math.floor(Date.now() / 1000) % 30);
    console.info(`${email} code: ${code} (valid for ${secondsLeft}s)`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
