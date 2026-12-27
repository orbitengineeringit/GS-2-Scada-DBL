import { z } from 'zod';

export const LoginRequestSchema = z.object({
  username: z.string().min(1, 'Username is required').max(128),
  password: z.string().min(1, 'Password is required').max(256),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UserProfileSchema = z.object({
  username: z.string(),
  role: z.enum(['operator', 'admin', 'viewer']),
  displayName: z.string(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const SessionResponseSchema = z.object({
  authenticated: z.boolean(),
  user: UserProfileSchema.nullable(),
  sessionExpiresAt: z.string().nullable(),
  csrfToken: z.string().optional(),
});
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

export const ProjectIdentitySchema = z.object({
  client: z.literal('Dilip Buildcon Limited (DBL)'),
  projectTitle: z.literal('Gandhisagar Package'),
  district: z.literal('District Neemuch, Madhya Pradesh'),
  systemName: z.literal('DBL Gandhisagar SCADA'),
  totalOhts: z.number().int().min(1).max(9999),
  environment: z.enum(['development', 'staging', 'production']),
  isDemo: z.boolean(),
  brokerType: z.enum(['public-prototype', 'private-tls']),
});
export type ProjectIdentity = z.infer<typeof ProjectIdentitySchema>;
