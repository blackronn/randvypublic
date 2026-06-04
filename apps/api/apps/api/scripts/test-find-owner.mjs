import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const owners = await prisma.user.findMany({
  where: { role: 'BUSINESS_OWNER', isVerified: true },
  select: {
    id: true, email: true, firstName: true,
    ownedBusiness: { select: { id: true, name: true, slug: true } },
  },
  take: 3,
});
console.log(JSON.stringify(owners, null, 2));
await prisma.$disconnect();
