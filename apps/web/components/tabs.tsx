'use client';
import Link from 'next/link';
import './tabs.css';

/** Parts of one record. Each has its own address, so a link or Back opens the right one. */
export function Tabs({
  label,
  current,
  items,
}: {
  label: string;
  current: string;
  items: { id: string; title: string; href: string }[];
}) {
  return (
    <nav className="tabs" aria-label={label}>
      {items.map(({ id, title, href }) => (
        <Link
          key={id}
          href={href}
          scroll={false}
          aria-current={id === current ? 'page' : undefined}
        >
          {title}
        </Link>
      ))}
    </nav>
  );
}
