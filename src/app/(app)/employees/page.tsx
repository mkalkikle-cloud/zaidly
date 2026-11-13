import { requireActorPage } from '@/lib/session';
import { employeesOverview } from '@/services/employees-query';
import { plain } from '@/lib/json';
import { EmployeesClient } from './employees-client';

export default async function EmployeesPage() {
  const actor = await requireActorPage();
  return <EmployeesClient data={plain(await employeesOverview(actor))} />;
}
