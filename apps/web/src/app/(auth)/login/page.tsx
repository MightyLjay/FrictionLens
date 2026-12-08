import type { Metadata } from 'next';
import type { SearchParams } from '@/lib/utils';
import { AuthCard } from '../auth-card';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return <AuthCard mode="login" searchParams={await searchParams} />;
}
