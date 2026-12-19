import dotenv from 'dotenv';
import Joi from 'joi';

dotenv.config();

const envSchema = Joi.object({
  PORT: Joi.number().integer().positive().default(4010),
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  DATABASE_URL: Joi.string().min(1).required(),
  JWT_SECRET: Joi.string().min(16).required(),
  JWT_EXPIRES_IN: Joi.string().default('12h'),
  CORS_ORIGIN: Joi.string().default('http://localhost:3000'),
  BOOTSTRAP_SUPER_ADMIN_TOKEN: Joi.string().allow('').optional(),
}).unknown(true);

const { value, error } = envSchema.validate(process.env, { abortEarly: false });
if (error) {
  console.error(
    'Invalid environment configuration:',
    error.details.map((d) => d.message)
  );
  process.exit(1);
}

export const env = value as {
  PORT: number;
  NODE_ENV: 'development' | 'test' | 'production';
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  CORS_ORIGIN: string;
  BOOTSTRAP_SUPER_ADMIN_TOKEN?: string;
};
