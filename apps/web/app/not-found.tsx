import { PageNotFound } from '../components/not-found';
import { WorkspaceShell } from '../components/shell/workspace-shell';

export default function NotFound() {
  return (
    <WorkspaceShell>
      <PageNotFound />
    </WorkspaceShell>
  );
}
