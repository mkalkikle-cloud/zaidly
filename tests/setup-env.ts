process.env.TZ = 'Africa/Tripoli';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/forza_test?schema=public';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_PATH ??= '/tmp/forza-test-storage';
process.env.BACKUP_PATH ??= '/tmp/forza-test-backups';
process.env.APP_URL ??= 'http://localhost:3000';
process.env.TRACKING_URL ??= 'http://localhost:3000';
