import React from 'react';

export default function GenreChip({ label, onClick, active = false }) {
  if (!label) return null;

  return (
    <span
      onClick={onClick}
      className={`
        inline-block px-2.5 py-0.5 rounded-full text-[11px] font-medium
        transition-colors backdrop-blur-sm select-none
        ${onClick ? 'cursor-pointer' : 'cursor-default'}
        ${
          active
            ? 'bg-[#ffb800] text-[#09090a] font-bold border border-[#ffb800]'
            : 'text-ink-secondary bg-surface-subtle border border-line-subtle hover:border-brand-border hover:text-brand-text'
        }
      `}
    >
      {label.trim()}
    </span>
  );
}