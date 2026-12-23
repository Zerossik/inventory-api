import bcrypt from 'bcrypt';
import { Router } from 'express';
import { ApiError } from '../api-error.js';
import type { AppDatabase } from '../db/database.js';
import { validateBody } from '../validate-body.js';
import { registerSchema } from './auth.schemas.js';
import { users } from './users.table.js';

const BCRYPT_COST = 12;

export function authRoutes(db: AppDatabase): Router {
  const router = Router();

  router.post('/auth/register', async (req, res) => {
    const { email, password } = validateBody(registerSchema, req.body);
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

    // The unique index decides, so simultaneous registrations cannot both succeed.
    const user = db
      .insert(users)
      .values({ email, passwordHash })
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id, email: users.email })
      .get();
    if (!user) {
      throw new ApiError(409, 'CONFLICT', 'Email is already registered');
    }
    res.status(201).json(user);
  });

  return router;
}
