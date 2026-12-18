import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AuthPort, AuthUser } from '@humanzee/core';

export class SupabaseAuthAdapter implements AuthPort {
  private readonly client: SupabaseClient;

  constructor(supabaseUrl: string, supabaseAnonKey: string) {
    this.client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async getCurrentUser(authHeader: string | undefined | null): Promise<AuthUser | null> {
    if (!authHeader?.startsWith('Bearer ')) {
      return null;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) return null;

    const { data, error } = await this.client.auth.getUser(token);
    if (error || !data.user) {
      return null;
    }

    return {
      id: data.user.id,
      email: data.user.email ?? 'unknown@humanzee.dev',
      displayName:
        (data.user.user_metadata?.full_name as string | undefined) ??
        data.user.email?.split('@')[0],
    };
  }
}
