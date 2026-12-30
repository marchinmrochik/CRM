import { WorkspaceShell } from '../../components/shell/workspace-shell';

export default function FocusedLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceShell focused>{children}</WorkspaceShell>;
}
