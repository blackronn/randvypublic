'use client';

import { useState } from 'react';
import { ExternalLink } from '@/components/icons';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';

interface LegalDocumentLinkProps {
  href: string;
  title: string;
  children: React.ReactNode;
  className?: string;
}

export function LegalDocumentLink({ href, title, children, className }: LegalDocumentLinkProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
        className={cn('font-medium text-primary hover:underline', className)}
      >
        {children}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title} size="lg">
        <iframe src={href} title={title} className="h-[65vh] w-full border-0" />
        <div className="mt-3 flex justify-end border-t border-border-soft pt-3">
          <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
            Tam sayfada aç <ExternalLink size={13} />
          </a>
        </div>
      </Modal>
    </>
  );
}
