import { AuthPage } from '@/components/auth-page';
import { SignupForm } from '@/components/signup-form';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Create account',
};

export default function SignUpPage() {
  return (
    <AuthPage>
      <SignupForm />
    </AuthPage>
  );
}
