import { requireActorPage } from '@/lib/session';
import { PageHeader } from '@/ui/components/card';

export default async function DashboardPage() {
  const actor = await requireActorPage();
  return <PageHeader title={`مرحباً ${actor.fullName}`} description="لوحة التحكم" />;
}
