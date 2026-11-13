import { requireActorPage } from '@/lib/session';
import { employeeStatement } from '@/services/employees.service';
import { plain } from '@/lib/json';
import { EmployeeDetail } from './employee-detail';

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActorPage();
  const { id } = await params;
  return <EmployeeDetail st={plain(await employeeStatement(actor, id))} />;
}
