import { LoginForm } from "@/components/LoginForm";

export default function AdminLoginPage() {
  return <LoginForm mode="admin" defaultNext="/nadmin" />;
}
