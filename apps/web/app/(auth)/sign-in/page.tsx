import type { Metadata } from 'next';
import { AuthPage } from '@/components/auth-page';
import { LoginForm } from '@/components/login-form';

export const metadata: Metadata = {
  title: 'Sign in',
};

export default function SignInPage() {
  return (
    <AuthPage>
      <LoginForm />
    </AuthPage>
  );
}
