import { AuthPage } from '@/components/auth-page';
import { LoginForm } from '@/components/login-form';
import type { Metadata } from 'next';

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
