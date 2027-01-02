'use client';
import { Plus } from 'lucide-react';

/** Keeps the page short: the fields appear when something is added. */
export function AddForm({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="add-form">
      <summary className="button">
        <Plus size={15} aria-hidden="true" />
        {title}
      </summary>
      {children}
    </details>
  );
}
