import { connection } from 'next/server'
import { isTestMode } from '@/lib/test-mode'
import { LoginScreen } from './login-form'

export default async function LoginPage() {
  // Read `mode` when the page is requested, not when the app is built.
  await connection()
  return <LoginScreen testMode={isTestMode()} />
}
