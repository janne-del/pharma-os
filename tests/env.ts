process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://pharma:pharma@localhost:5432/pharma_os_test?schema=public";
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.TZ = "Africa/Cairo";
