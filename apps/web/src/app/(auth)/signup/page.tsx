import type { Metadata } from 'next';
import type { SearchParams } from '@/lib/utils';
import { AuthCard } from '../auth-card';

export const metadata: Metadata = { title: 'Create your account' };

export default async function SignupPage({ searchParams }: { searchParams: SearchParams }) {
  return <AuthCard mode="signup" searchParams={await searchParams} />;
}
