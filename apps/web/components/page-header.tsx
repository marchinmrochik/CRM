'use client';

export const appName = 'Job Search OS';

export function PageTitle({ title }: { title: string }) {
  return <title>{`${title} · ${appName}`}</title>;
}
export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  return (
    <>
      <PageTitle title={title} />
      <header className="page-header">
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {children}
      </header>
    </>
  );
}
